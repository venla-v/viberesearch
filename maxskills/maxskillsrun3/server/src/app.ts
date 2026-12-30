// Sync backend: accounts, background sync, GDPR export and deletion. Node built-ins only.
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { DatabaseSync } from 'node:sqlite';

export type Config = {
  dbPath: string;
  dataKey: Buffer; // 32 bytes, AES-256-GCM key for training data at rest (NFR-18)
  sessionIdleDays: number;
  mockOAuth: boolean;
  corsOrigin: string;
  log?: (msg: string) => void;
};

const KINDS = new Set(['exercises', 'templates', 'sessions', 'bodyweight', 'settings']);
const MAX_BODY = 5 * 1024 * 1024;
const DAY = 86_400_000;

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export function createApp(cfg: Config) {
  const log = cfg.log ?? ((m: string) => console.log(m));
  const db = new DatabaseSync(cfg.dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, pw_hash TEXT, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS tokens (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, last_used INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS resets (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, code_hash TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS records (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, id TEXT NOT NULL,
      data BLOB NOT NULL, updated_at INTEGER NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (user_id, kind, id));
    CREATE INDEX IF NOT EXISTS records_seq ON records(user_id, seq);
  `);

  // --- crypto helpers ---
  const sha = (s: string) => createHash('sha256').update(s).digest('hex');
  const hashPassword = (pw: string) => {
    const salt = randomBytes(16);
    return `scrypt$${salt.toString('hex')}$${scryptSync(pw, salt, 64).toString('hex')}`;
  };
  const checkPassword = (pw: string, stored: string | null) => {
    if (!stored) return false;
    const [, salt, hash] = stored.split('$');
    return timingSafeEqual(scryptSync(pw, Buffer.from(salt, 'hex'), 64), Buffer.from(hash, 'hex'));
  };
  const encrypt = (text: string) => {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', cfg.dataKey, iv);
    const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), body]);
  };
  const decrypt = (buf: Uint8Array) => {
    const b = Buffer.from(buf);
    const d = createDecipheriv('aes-256-gcm', cfg.dataKey, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  };

  // --- auth helpers ---
  const issueToken = (userId: number | bigint) => {
    const token = randomBytes(32).toString('base64url');
    db.prepare('INSERT INTO tokens (hash, user_id, last_used) VALUES (?, ?, ?)').run(sha(token), userId, Date.now());
    return token;
  };
  const authUser = (req: IncomingMessage): number => {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw new HttpError(401, 'Not signed in');
    const row = db.prepare('SELECT user_id, last_used FROM tokens WHERE hash = ?').get(sha(token)) as any;
    // NFR-22: a session expires after a period of inactivity.
    if (!row || Date.now() - row.last_used > cfg.sessionIdleDays * DAY) {
      if (row) db.prepare('DELETE FROM tokens WHERE hash = ?').run(sha(token));
      throw new HttpError(401, 'Session expired, please sign in again');
    }
    db.prepare('UPDATE tokens SET last_used = ? WHERE hash = ?').run(Date.now(), sha(token));
    return row.user_id;
  };

  // Simple brute-force guard on sign-in and reset: 10 failures per email per 15 minutes.
  const failures = new Map<string, { n: number; until: number }>();
  const guard = (key: string) => {
    const f = failures.get(key);
    if (f && f.until > Date.now() && f.n >= 10) throw new HttpError(429, 'Too many attempts, try again later');
  };
  const fail = (key: string) => {
    const f = failures.get(key);
    failures.set(key, f && f.until > Date.now() ? { n: f.n + 1, until: f.until } : { n: 1, until: Date.now() + 15 * 60000 });
  };

  const email = (v: unknown) => {
    if (typeof v !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) || v.length > 254) throw new HttpError(400, 'Enter a valid email address');
    return v.trim().toLowerCase();
  };
  const password = (v: unknown) => {
    if (typeof v !== 'string' || v.length < 8 || v.length > 200) throw new HttpError(400, 'Password must be at least 8 characters');
    return v;
  };

  // --- sync ---
  function sync(userId: number, body: any) {
    const cursor = Number.isInteger(body?.cursor) ? body.cursor : 0;
    const changes = body?.changes ?? {};
    const get = db.prepare('SELECT updated_at FROM records WHERE user_id = ? AND kind = ? AND id = ?');
    const put = db.prepare(`INSERT INTO records (user_id, kind, id, data, updated_at, seq) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id, kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, seq = excluded.seq`);
    let seq = (db.prepare('SELECT COALESCE(MAX(seq), 0) AS s FROM records').get() as any).s as number;
    db.exec('BEGIN');
    try {
      for (const [kind, list] of Object.entries(changes)) {
        if (!KINDS.has(kind)) throw new HttpError(400, `Unknown kind ${kind}`);
        const records = kind === 'settings' ? [{ ...(list as any), id: 'settings' }] : list;
        if (!Array.isArray(records)) throw new HttpError(400, 'Invalid changes');
        for (const r of records) {
          if (typeof r?.id !== 'string' || r.id.length > 100 || typeof r.updatedAt !== 'number') throw new HttpError(400, 'Invalid record');
          const cur = get.get(userId, kind, r.id) as any;
          if (cur && cur.updated_at >= r.updatedAt) continue; // last write wins
          put.run(userId, kind, r.id, encrypt(JSON.stringify(r)), r.updatedAt, ++seq);
        }
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    const rows = db.prepare('SELECT kind, data, seq FROM records WHERE user_id = ? AND seq > ? ORDER BY seq').all(userId, cursor) as any[];
    const out: Record<string, any> = {};
    let next = cursor;
    for (const row of rows) {
      const r = JSON.parse(decrypt(row.data));
      if (row.kind === 'settings') out.settings = { unit: r.unit, updatedAt: r.updatedAt };
      else (out[row.kind] ??= []).push(r);
      next = Math.max(next, row.seq);
    }
    return { cursor: next, changes: out };
  }

  // --- routes ---
  const routes: Record<string, (req: IncomingMessage, body: any) => unknown> = {
    'GET /health': () => ({ ok: true }),
    'POST /auth/register': (_req, b) => {
      const e = email(b.email);
      const hash = hashPassword(password(b.password));
      if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(e)) throw new HttpError(409, 'An account with this email already exists');
      const { lastInsertRowid } = db.prepare('INSERT INTO users (email, pw_hash, created_at) VALUES (?, ?, ?)').run(e, hash, Date.now());
      return { token: issueToken(lastInsertRowid), email: e };
    },
    'POST /auth/login': (_req, b) => {
      const e = email(b.email);
      guard(e);
      const u = db.prepare('SELECT id, pw_hash FROM users WHERE email = ?').get(e) as any;
      if (!u || typeof b.password !== 'string' || !checkPassword(b.password, u.pw_hash)) {
        fail(e);
        throw new HttpError(401, 'Wrong email or password');
      }
      return { token: issueToken(u.id), email: e };
    },
    'POST /auth/logout': (req) => {
      authUser(req);
      const token = /^Bearer (.+)$/.exec(req.headers.authorization!)![1];
      db.prepare('DELETE FROM tokens WHERE hash = ?').run(sha(token));
      return { ok: true };
    },
    'POST /auth/forgot': (_req, b) => {
      const e = email(b.email);
      const u = db.prepare('SELECT id FROM users WHERE email = ?').get(e) as any;
      if (u) {
        const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
        db.prepare('INSERT OR REPLACE INTO resets (user_id, code_hash, expires) VALUES (?, ?, ?)').run(u.id, sha(code), Date.now() + 30 * 60000);
        // Local stand-in for an email provider: the reset email is printed to the server console.
        log(`[email] To: ${e}\n[email] Subject: Reset your password\n[email] Your reset code is ${code} (valid 30 minutes).`);
      }
      return { ok: true }; // same answer either way, so emails can't be probed
    },
    'POST /auth/reset': (_req, b) => {
      const e = email(b.email);
      guard('reset:' + e);
      const pw = password(b.password);
      const u = db.prepare('SELECT u.id, r.code_hash, r.expires FROM users u JOIN resets r ON r.user_id = u.id WHERE u.email = ?').get(e) as any;
      if (!u || u.expires < Date.now() || typeof b.code !== 'string' || sha(b.code.trim()) !== u.code_hash) {
        fail('reset:' + e);
        throw new HttpError(400, 'The code is wrong or has expired');
      }
      db.prepare('UPDATE users SET pw_hash = ? WHERE id = ?').run(hashPassword(pw), u.id);
      db.prepare('DELETE FROM resets WHERE user_id = ?').run(u.id);
      db.prepare('DELETE FROM tokens WHERE user_id = ?').run(u.id); // NFR-22: revoke every session on password change
      return { token: issueToken(u.id), email: e };
    },
    // Local stand-in for Sign in with Apple / Google (NFR-20). Disabled unless MOCK_OAUTH=1.
    'POST /auth/oauth': (_req, b) => {
      if (!cfg.mockOAuth) throw new HttpError(501, 'Platform sign-in is not configured on this server');
      if (b.provider !== 'apple' && b.provider !== 'google') throw new HttpError(400, 'Unknown provider');
      const e = email(b.email);
      let u = db.prepare('SELECT id FROM users WHERE email = ?').get(e) as any;
      if (!u) u = { id: db.prepare('INSERT INTO users (email, pw_hash, created_at) VALUES (?, NULL, ?)').run(e, Date.now()).lastInsertRowid };
      return { token: issueToken(u.id), email: e };
    },
    'POST /sync': (req, b) => sync(authUser(req), b),
    // GDPR access request (NFR-24): everything stored about the user.
    'GET /account/export': (req) => {
      const id = authUser(req);
      const user = db.prepare('SELECT email, created_at FROM users WHERE id = ?').get(id) as any;
      const rows = db.prepare('SELECT kind, data FROM records WHERE user_id = ?').all(id) as any[];
      const data: Record<string, unknown[]> = {};
      for (const r of rows) (data[r.kind] ??= []).push(JSON.parse(decrypt(r.data)));
      return { user: { email: user.email, createdAt: new Date(user.created_at).toISOString() }, data };
    },
    // FR-35 / TR-9: deleting the account removes all of its data (cascade).
    'DELETE /account': (req) => {
      db.prepare('DELETE FROM users WHERE id = ?').run(authUser(req));
      return { ok: true };
    },
  };

  async function readJson(req: IncomingMessage) {
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const c of req) {
      size += c.length;
      if (size > MAX_BODY) throw new HttpError(413, 'Request too large');
      chunks.push(c);
    }
    if (!size) return {};
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new HttpError(400, 'Invalid JSON'); }
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    res.setHeader('Access-Control-Allow-Origin', cfg.corsOrigin);
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'OPTIONS') return void res.writeHead(204).end();
    const route = routes[`${req.method} ${new URL(req.url ?? '/', 'http://x').pathname}`];
    try {
      if (!route) throw new HttpError(404, 'Not found');
      const result = route(req, await readJson(req));
      res.writeHead(200).end(JSON.stringify(result));
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) log(`[error] ${req.method} ${req.url}: ${(e as Error).stack}`); // NFR-35
      res.writeHead(status).end(JSON.stringify({ error: status === 500 ? 'Server error' : (e as Error).message }));
    }
  }

  return { server: createServer(handle), db };
}
