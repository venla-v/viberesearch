import express from 'express';
import cors from 'cors';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual, createHash, createCipheriv, createDecipheriv } from 'node:crypto';

const KINDS = new Set(['exercises', 'templates', 'workouts', 'bodyweights', 'settings']);
const sha = (s) => createHash('sha256').update(s).digest('hex');

function hashPassword(pw) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${scryptSync(pw, salt, 64).toString('hex')}`;
}
function checkPassword(pw, stored) {
  const [, salt, hash] = stored.split('$');
  const got = scryptSync(pw, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(got, Buffer.from(hash, 'hex'));
}

/**
 * @param {{ dbPath: string, dataKey: Buffer, sendMail: (to: string, subject: string, body: string) => void,
 *   sessionIdleMs?: number, now?: () => number }} opts
 */
export function createApp({ dbPath, dataKey, sendMail, sessionIdleMs = 30 * 86400000, now = Date.now }) {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, pw TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, last_seen INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS resets (token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS records (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, id TEXT NOT NULL,
      updated_at INTEGER NOT NULL, deleted INTEGER NOT NULL, data BLOB NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (user_id, kind, id));
    CREATE INDEX IF NOT EXISTS records_seq ON records(user_id, seq);
  `);

  // Record payloads are encrypted at rest with AES-256-GCM.
  const enc = (obj) => {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', dataKey, iv);
    const body = Buffer.concat([c.update(JSON.stringify(obj)), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), body]);
  };
  const dec = (buf) => {
    const b = Buffer.from(buf);
    const d = createDecipheriv('aes-256-gcm', dataKey, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString());
  };

  const newSession = (userId) => {
    const token = randomBytes(32).toString('base64url');
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(sha(token), userId, now());
    return token;
  };

  // shortcut: in-memory login throttle, resets on restart and is per-process; use a shared store when scaling out.
  const fails = new Map();
  const throttled = (email) => {
    const f = fails.get(email);
    return f && f.n >= 10 && now() - f.t < 15 * 60000;
  };

  const app = express();
  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));

  const creds = (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return res.status(400).json({ error: 'Enter a valid email address.' }), null;
    if (password.length < 8 || password.length > 200) return res.status(400).json({ error: 'Password must be at least 8 characters.' }), null;
    return { email, password };
  };

  app.get('/health', (_req, res) => res.json({ ok: true }));

  app.post('/auth/register', (req, res) => {
    const c = creds(req, res); if (!c) return;
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(c.email)) return res.status(409).json({ error: 'An account with this email already exists.' });
    const id = randomBytes(12).toString('hex');
    db.prepare('INSERT INTO users VALUES (?, ?, ?, ?)').run(id, c.email, hashPassword(c.password), now());
    res.json({ token: newSession(id), email: c.email });
  });

  app.post('/auth/login', (req, res) => {
    const c = creds(req, res); if (!c) return;
    if (throttled(c.email)) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
    const u = db.prepare('SELECT * FROM users WHERE email = ?').get(c.email);
    if (!u || !checkPassword(c.password, u.pw)) {
      const f = fails.get(c.email) ?? { n: 0, t: now() };
      fails.set(c.email, { n: f.n + 1, t: now() });
      return res.status(401).json({ error: 'Wrong email or password.' });
    }
    fails.delete(c.email);
    res.json({ token: newSession(u.id), email: u.email });
  });

  app.post('/auth/forgot', (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const u = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (u) {
      const code = randomBytes(4).toString('hex').toUpperCase();
      db.prepare('INSERT INTO resets VALUES (?, ?, ?)').run(sha(code), u.id, now() + 3600000);
      sendMail(email, 'Reset your password', `Your password reset code is ${code}. It expires in 1 hour.`);
    }
    res.json({ ok: true }); // same answer either way, so accounts cannot be discovered
  });

  app.post('/auth/reset', (req, res) => {
    const code = String(req.body?.code ?? '').trim().toUpperCase();
    const password = String(req.body?.password ?? '');
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    const r = db.prepare('SELECT * FROM resets WHERE token = ?').get(sha(code));
    if (!r || r.expires < now()) return res.status(400).json({ error: 'This code is invalid or has expired.' });
    db.prepare('UPDATE users SET pw = ? WHERE id = ?').run(hashPassword(password), r.user_id);
    db.prepare('DELETE FROM resets WHERE user_id = ?').run(r.user_id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(r.user_id); // revoke all sessions
    res.json({ ok: true });
  });

  // Every route below requires a valid, recently used session token.
  const auth = (req, res, next) => {
    const token = (req.get('authorization') ?? '').replace(/^Bearer /, '');
    const s = token && db.prepare('SELECT * FROM sessions WHERE token = ?').get(sha(token));
    if (!s || now() - s.last_seen > sessionIdleMs) {
      if (s) db.prepare('DELETE FROM sessions WHERE token = ?').run(s.token);
      return res.status(401).json({ error: 'Please sign in again.' });
    }
    db.prepare('UPDATE sessions SET last_seen = ? WHERE token = ?').run(now(), s.token);
    req.userId = s.user_id; req.sessionToken = s.token;
    next();
  };

  app.post('/auth/logout', auth, (req, res) => {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(req.sessionToken);
    res.json({ ok: true });
  });

  app.delete('/account', auth, (req, res) => {
    db.prepare('DELETE FROM users WHERE id = ?').run(req.userId); // cascades to sessions, resets, records
    res.json({ ok: true });
  });

  const rowsSince = (userId, cursor) =>
    db.prepare('SELECT * FROM records WHERE user_id = ? AND seq > ? ORDER BY seq').all(userId, cursor)
      .map((r) => ({ kind: r.kind, record: dec(r.data) }));

  app.get('/export', auth, (req, res) => {
    const user = db.prepare('SELECT email, created FROM users WHERE id = ?').get(req.userId);
    res.json({ user, records: rowsSince(req.userId, 0) });
  });

  /** Push local changes and pull everything changed since the client's cursor. Last write (by updatedAt) wins per record. */
  app.post('/sync', auth, (req, res) => {
    const cursor = Number(req.body?.cursor) || 0;
    const changes = Array.isArray(req.body?.changes) ? req.body.changes : [];
    for (const ch of changes) {
      const r = ch?.record;
      if (!KINDS.has(ch?.kind) || typeof r?.id !== 'string' || r.id.length > 100 || !Number.isFinite(r.updatedAt))
        return res.status(400).json({ error: 'Invalid change.' });
    }
    db.exec('BEGIN');
    try {
      const existing = db.prepare('SELECT updated_at FROM records WHERE user_id = ? AND kind = ? AND id = ?');
      const upsert = db.prepare(`INSERT INTO records VALUES (?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM records))
        ON CONFLICT(user_id, kind, id) DO UPDATE SET updated_at = excluded.updated_at, deleted = excluded.deleted, data = excluded.data, seq = excluded.seq`);
      for (const { kind, record } of changes) {
        const e = existing.get(req.userId, kind, record.id);
        if (e && e.updated_at >= record.updatedAt) continue;
        upsert.run(req.userId, kind, record.id, record.updatedAt, record.deleted ? 1 : 0, enc(record));
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    const out = rowsSince(req.userId, cursor);
    const max = db.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM records WHERE user_id = ?').get(req.userId).m;
    res.json({ cursor: max, changes: out });
  });

  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  });

  return { app, db };
}
