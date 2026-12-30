// Backend API: accounts, sessions, password reset and record sync. No external dependencies.
import http from 'node:http';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export const RECORD_TYPES = ['exercise', 'template', 'workout', 'bodyweight', 'settings'];
const SESSION_IDLE_MS = 30 * 24 * 3600 * 1000;
const RESET_TTL_MS = 30 * 60 * 1000;
const MAX_BODY = 10 * 1024 * 1024;

function openDb(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, pw_hash TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL, last_used INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS resets (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS records (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, type TEXT NOT NULL, id TEXT NOT NULL,
      updated_at INTEGER NOT NULL, deleted INTEGER NOT NULL, data TEXT, seq INTEGER NOT NULL,
      PRIMARY KEY (user_id, type, id));
    CREATE INDEX IF NOT EXISTS records_seq ON records(user_id, seq);
  `);
  return db;
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function checkPassword(pw, stored) {
  const [, saltHex, hashHex] = stored.split('$');
  const hash = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), 64);
  return crypto.timingSafeEqual(hash, Buffer.from(hashHex, 'hex'));
}

// AES-256-GCM for record payloads at rest (NFR-18).
function makeCipher(keyHex) {
  const key = Buffer.from(keyHex, 'hex');
  if (key.length !== 32) throw new Error('DATA_KEY must be 64 hex characters (32 bytes)');
  return {
    encrypt(obj) {
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', key, iv);
      const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
    },
    decrypt(b64) {
      const buf = Buffer.from(b64, 'base64');
      const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
      d.setAuthTag(buf.subarray(12, 28));
      return JSON.parse(Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8'));
    },
  };
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const validEmail = (e) => typeof e === 'string' && e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
function validPassword(p) {
  if (typeof p !== 'string' || p.length < 8 || p.length > 200) throw new HttpError(400, 'Password must be 8–200 characters');
}

export function createApp({ dbPath = ':memory:', dataKey, sendMail, authRateLimit = 30, now = () => Date.now() }) {
  const db = openDb(dbPath);
  const cipher = makeCipher(dataKey);
  const hits = new Map(); // ip -> { count, resetAt }

  function rateLimit(ip) {
    const t = now();
    const h = hits.get(ip);
    if (!h || h.resetAt < t) { hits.set(ip, { count: 1, resetAt: t + 15 * 60 * 1000 }); return; }
    if (++h.count > authRateLimit) throw new HttpError(429, 'Too many attempts, try again later');
  }

  function newSession(userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    const t = now();
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').run(sha256(token), userId, t, t);
    return token;
  }

  function authenticate(req) {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    if (!m) throw new HttpError(401, 'Not signed in');
    const th = sha256(m[1]);
    const s = db.prepare('SELECT s.user_id, s.last_used, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE token_hash = ?').get(th);
    if (!s) throw new HttpError(401, 'Session expired');
    if (now() - s.last_used > SESSION_IDLE_MS) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(th);
      throw new HttpError(401, 'Session expired');
    }
    db.prepare('UPDATE sessions SET last_used = ? WHERE token_hash = ?').run(now(), th);
    return { userId: s.user_id, email: s.email, tokenHash: th };
  }

  function sync(userId, body) {
    const since = Number.isInteger(body.since) ? body.since : 0;
    const changes = Array.isArray(body.changes) ? body.changes : [];
    const rejected = [];
    db.exec('BEGIN');
    try {
      let seq = db.prepare('SELECT COALESCE(MAX(seq), 0) AS s FROM records WHERE user_id = ?').get(userId).s;
      const get = db.prepare('SELECT updated_at FROM records WHERE user_id = ? AND type = ? AND id = ?');
      const put = db.prepare(`INSERT INTO records VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, type, id) DO UPDATE SET updated_at = excluded.updated_at, deleted = excluded.deleted,
        data = excluded.data, seq = excluded.seq`);
      for (const c of changes) {
        if (!RECORD_TYPES.includes(c?.type) || typeof c.id !== 'string' || c.id.length > 100 || !Number.isFinite(c.updatedAt)) {
          throw new HttpError(400, 'Invalid change');
        }
        const existing = get.get(userId, c.type, c.id);
        // Last writer wins per record, by client edit time; ties keep the server copy (deterministic).
        if (existing && existing.updated_at >= c.updatedAt) { rejected.push(c); continue; }
        const data = c.deleted ? null : cipher.encrypt(c.data ?? null);
        put.run(userId, c.type, c.id, Math.trunc(c.updatedAt), c.deleted ? 1 : 0, data, ++seq);
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    const rows = db.prepare('SELECT * FROM records WHERE user_id = ? AND seq > ? ORDER BY seq').all(userId, since);
    // Changes that lost a conflict come back with the winning server copy, even if the client cursor is past it.
    const one = db.prepare('SELECT * FROM records WHERE user_id = ? AND type = ? AND id = ?');
    const seen = new Set(rows.map((r) => `${r.type}:${r.id}`));
    for (const c of rejected) if (!seen.has(`${c.type}:${c.id}`)) rows.push(one.get(userId, c.type, c.id));
    const cursor = db.prepare('SELECT COALESCE(MAX(seq), 0) AS s FROM records WHERE user_id = ?').get(userId).s;
    return {
      cursor,
      records: rows.map((r) => ({
        type: r.type, id: r.id, updatedAt: r.updated_at, deleted: !!r.deleted,
        data: r.data ? cipher.decrypt(r.data) : null,
      })),
    };
  }

  async function route(req, ip) {
    const url = new URL(req.url, 'http://x');
    const key = `${req.method} ${url.pathname}`;
    const body = req.method === 'POST' ? await readJson(req) : {};

    if (url.pathname.startsWith('/auth/')) rateLimit(ip);

    switch (key) {
      case 'GET /health': return { ok: true };
      case 'POST /auth/register': {
        const email = String(body.email || '').trim().toLowerCase();
        if (!validEmail(email)) throw new HttpError(400, 'Enter a valid email address');
        validPassword(body.password);
        if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new HttpError(409, 'An account with this email already exists');
        const id = crypto.randomUUID();
        db.prepare('INSERT INTO users VALUES (?, ?, ?, ?)').run(id, email, hashPassword(body.password), now());
        return { token: newSession(id), email };
      }
      case 'POST /auth/login': {
        const email = String(body.email || '').trim().toLowerCase();
        const u = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
        if (!u || typeof body.password !== 'string' || !checkPassword(body.password, u.pw_hash)) {
          throw new HttpError(401, 'Wrong email or password');
        }
        return { token: newSession(u.id), email };
      }
      case 'POST /auth/logout': {
        const a = authenticate(req);
        db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(a.tokenHash);
        return { ok: true };
      }
      case 'POST /auth/forgot': {
        const email = String(body.email || '').trim().toLowerCase();
        const u = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
        if (u) {
          const code = crypto.randomBytes(5).toString('hex').toUpperCase();
          db.prepare('INSERT INTO resets VALUES (?, ?, ?)').run(sha256(code), u.id, now() + RESET_TTL_MS);
          await sendMail(email, 'Reset your password', `Your password reset code is ${code}. It expires in 30 minutes.`);
        }
        return { ok: true }; // same answer either way, so emails cannot be probed
      }
      case 'POST /auth/reset': {
        const code = String(body.code || '').trim().toUpperCase();
        validPassword(body.password);
        const r = db.prepare('SELECT * FROM resets WHERE token_hash = ?').get(sha256(code));
        if (!r || r.expires_at < now()) throw new HttpError(400, 'Reset code is invalid or expired');
        db.prepare('UPDATE users SET pw_hash = ? WHERE id = ?').run(hashPassword(body.password), r.user_id);
        db.prepare('DELETE FROM resets WHERE user_id = ?').run(r.user_id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(r.user_id); // revoke all sessions (NFR-22)
        return { ok: true };
      }
      case 'GET /me': {
        const a = authenticate(req);
        return { email: a.email };
      }
      case 'POST /sync': {
        const a = authenticate(req);
        return sync(a.userId, body);
      }
      case 'DELETE /account': {
        const a = authenticate(req);
        db.prepare('DELETE FROM users WHERE id = ?').run(a.userId); // cascades to sessions, resets, records
        return { ok: true };
      }
      default: throw new HttpError(404, 'Not found');
    }
  }

  const handler = async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN || '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
    let status = 200, out;
    try {
      out = await route(req, req.socket.remoteAddress);
    } catch (e) {
      status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error('[error]', req.method, req.url, e);
      out = { error: status === 500 ? 'Server error' : e.message };
    }
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(out));
  };

  return { server: http.createServer(handler), db };
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new HttpError(413, 'Request too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch { reject(new HttpError(400, 'Invalid JSON')); }
    });
    req.on('error', reject);
  });
}
