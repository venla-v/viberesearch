import express from 'express';
import cors from 'cors';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomInt, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const SYNC_KINDS = new Set(['exercises', 'templates', 'sessions', 'bodyweights', 'settings']);
const SESSION_IDLE_MS = 30 * 24 * 3600 * 1000; // NFR-22: sessions expire after 30 days of inactivity
const RESET_TTL_MS = 30 * 60 * 1000;
const MAX_FAILS = 10;

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const now = () => Date.now();

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}
async function verifyPassword(password, stored) {
  const [, saltHex, keyHex] = stored.split('$');
  const key = await scryptAsync(password, Buffer.from(saltHex, 'hex'), 64);
  return timingSafeEqual(key, Buffer.from(keyHex, 'hex'));
}

export function createApp({ dbPath, sendEmail, corsOrigin }) {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, pw TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, last_used INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS resets (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, code_hash TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS records (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, id TEXT NOT NULL, updated_at INTEGER NOT NULL, deleted INTEGER NOT NULL,
      data TEXT NOT NULL, seq INTEGER NOT NULL,
      PRIMARY KEY (user_id, kind, id));
    CREATE TABLE IF NOT EXISTS seq (n INTEGER NOT NULL);
    INSERT INTO seq SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM seq);
  `);
  const fails = new Map(); // shortcut: in-memory throttle, per process; use a shared store when running several instances

  const newSession = (userId) => {
    const token = randomBytes(32).toString('base64url');
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(sha256(token), userId, now());
    return token;
  };
  const normEmail = (e) => (typeof e === 'string' ? e.trim().toLowerCase() : '');
  const validCreds = (email, password) =>
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && typeof password === 'string' && password.length >= 8 && password.length <= 200;

  const app = express();
  app.use(cors({ origin: corsOrigin ?? true }));
  app.use(express.json({ limit: '5mb' }));

  const auth = (req, res, next) => {
    const m = /^Bearer (.+)$/.exec(req.get('authorization') ?? '');
    const row = m && db.prepare('SELECT user_id, last_used FROM sessions WHERE token_hash = ?').get(sha256(m[1]));
    if (!row || now() - row.last_used > SESSION_IDLE_MS) return res.status(401).json({ error: 'unauthorized' });
    db.prepare('UPDATE sessions SET last_used = ? WHERE token_hash = ?').run(now(), sha256(m[1]));
    req.userId = row.user_id;
    req.tokenHash = sha256(m[1]);
    next();
  };

  app.get('/health', (_req, res) => res.json({ ok: true }));

  app.post('/auth/signup', async (req, res) => {
    const email = normEmail(req.body?.email);
    const { password } = req.body ?? {};
    if (!validCreds(email, password)) return res.status(400).json({ error: 'invalid_input' });
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return res.status(409).json({ error: 'email_taken' });
    const { lastInsertRowid } = db.prepare('INSERT INTO users (email, pw, created_at) VALUES (?, ?, ?)').run(email, await hashPassword(password), now());
    res.json({ token: newSession(Number(lastInsertRowid)), email });
  });

  app.post('/auth/login', async (req, res) => {
    const email = normEmail(req.body?.email);
    const f = fails.get(email);
    if (f && f.count >= MAX_FAILS && now() - f.at < 15 * 60 * 1000) return res.status(429).json({ error: 'too_many_attempts' });
    const user = db.prepare('SELECT id, pw FROM users WHERE email = ?').get(email);
    if (!user || typeof req.body?.password !== 'string' || !(await verifyPassword(req.body.password, user.pw))) {
      fails.set(email, { count: (f?.count ?? 0) + 1, at: now() });
      return res.status(401).json({ error: 'invalid_credentials' });
    }
    fails.delete(email);
    res.json({ token: newSession(user.id), email });
  });

  app.post('/auth/logout', auth, (req, res) => {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash);
    res.json({ ok: true });
  });

  app.post('/auth/forgot', (req, res) => {
    const email = normEmail(req.body?.email);
    const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (user) {
      const code = String(randomInt(0, 1e6)).padStart(6, '0');
      db.prepare('INSERT OR REPLACE INTO resets VALUES (?, ?, ?)').run(user.id, sha256(code), now() + RESET_TTL_MS);
      sendEmail({ to: email, subject: 'Reset your password', text: `Your password reset code is ${code}. It expires in 30 minutes.` });
    }
    res.json({ ok: true }); // same answer either way, so emails can't be probed
  });

  app.post('/auth/reset', async (req, res) => {
    const email = normEmail(req.body?.email);
    const { code, password } = req.body ?? {};
    if (!validCreds(email, password) || typeof code !== 'string') return res.status(400).json({ error: 'invalid_input' });
    const row = db.prepare('SELECT r.user_id, r.code_hash, r.expires FROM resets r JOIN users u ON u.id = r.user_id WHERE u.email = ?').get(email);
    if (!row || row.expires < now() || !timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(sha256(code)))) {
      return res.status(400).json({ error: 'invalid_code' });
    }
    db.prepare('UPDATE users SET pw = ? WHERE id = ?').run(await hashPassword(password), row.user_id);
    db.prepare('DELETE FROM resets WHERE user_id = ?').run(row.user_id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id); // revoke every session on password change
    fails.delete(email);
    res.json({ ok: true });
  });

  // Push local changes, pull everything newer than the client's cursor. Per-record last-write-wins on updatedAt.
  app.post('/sync', auth, (req, res) => {
    const { since = 0, changes = [] } = req.body ?? {};
    const valid =
      Number.isInteger(since) && Array.isArray(changes) &&
      changes.every((c) => c && SYNC_KINDS.has(c.kind) && typeof c.id === 'string' && c.id.length <= 100 && Number.isFinite(c.updatedAt) && typeof c.data === 'object');
    if (!valid) return res.status(400).json({ error: 'invalid_input' });

    const get = db.prepare('SELECT updated_at FROM records WHERE user_id = ? AND kind = ? AND id = ?');
    const put = db.prepare('INSERT OR REPLACE INTO records VALUES (?, ?, ?, ?, ?, ?, ?)');
    const bump = db.prepare('UPDATE seq SET n = n + 1 RETURNING n');
    db.exec('BEGIN');
    try {
      for (const c of changes) {
        const cur = get.get(req.userId, c.kind, c.id);
        if (cur && cur.updated_at >= c.updatedAt) continue; // ties keep the stored copy, so re-pushes are idempotent
        put.run(req.userId, c.kind, c.id, Math.trunc(c.updatedAt), c.deleted ? 1 : 0, JSON.stringify(c.data ?? {}), bump.get().n);
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    const rows = db.prepare('SELECT kind, id, updated_at, deleted, data, seq FROM records WHERE user_id = ? AND seq > ? ORDER BY seq').all(req.userId, since);
    res.json({
      cursor: rows.length ? rows.at(-1).seq : since,
      changes: rows.map((r) => ({ kind: r.kind, id: r.id, updatedAt: r.updated_at, deleted: !!r.deleted, data: JSON.parse(r.data) })),
    });
  });

  app.delete('/account', auth, (req, res) => {
    db.prepare('DELETE FROM users WHERE id = ?').run(req.userId); // cascades to sessions, resets, records
    res.json({ ok: true });
  });

  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'server_error' });
  });
  return app;
}
