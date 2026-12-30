import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';

const COLLECTIONS = new Set(['exercises', 'templates', 'sessions', 'bodyweights']);
const SESSION_IDLE_MS = 30 * 86400000; // NFR-22: sessions expire after 30 days without use
const RESET_TTL_MS = 3600000;
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');

// --- Password hashing: scrypt from Node's crypto (NFR-19) ---
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}
function verifyPassword(pw, stored) {
  const [salt, hash] = stored.split(':');
  const got = crypto.scryptSync(pw, Buffer.from(salt, 'hex'), 64);
  return crypto.timingSafeEqual(got, Buffer.from(hash, 'hex'));
}

// --- Encryption at rest for record payloads: AES-256-GCM (NFR-18) ---
function makeCipher(keyHex) {
  const key = Buffer.from(keyHex, 'hex');
  if (key.length !== 32) throw new Error('DATA_KEY must be 64 hex characters (32 bytes)');
  return {
    seal(text) {
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', key, iv);
      const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
    },
    open(b64) {
      const buf = Buffer.from(b64, 'base64');
      const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
      d.setAuthTag(buf.subarray(12, 28));
      return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8');
    },
  };
}

export function createApp({ dbPath = ':memory:', dataKey, sendEmail = console.log, corsOrigin = '*' } = {}) {
  const db = new DatabaseSync(dbPath);
  const cipher = makeCipher(dataKey);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, last_used INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS resets (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS records (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, collection TEXT NOT NULL, id TEXT NOT NULL,
      data TEXT NOT NULL, updated_at INTEGER NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (user_id, collection, id));
    CREATE INDEX IF NOT EXISTS records_seq ON records(user_id, seq);
    -- Writes that lost last-write-wins are kept here instead of being dropped silently (NFR-14).
    CREATE TABLE IF NOT EXISTS conflicts (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, collection TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, received_at INTEGER NOT NULL);
  `);

  const q = {
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    insertUser: db.prepare('INSERT INTO users (email, password, created_at) VALUES (?, ?, ?)'),
    setPassword: db.prepare('UPDATE users SET password = ? WHERE id = ?'),
    deleteUser: db.prepare('DELETE FROM users WHERE id = ?'),
    insertSession: db.prepare('INSERT INTO sessions VALUES (?, ?, ?)'),
    session: db.prepare('SELECT * FROM sessions WHERE token_hash = ?'),
    touchSession: db.prepare('UPDATE sessions SET last_used = ? WHERE token_hash = ?'),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    revokeAll: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
    insertReset: db.prepare('INSERT INTO resets VALUES (?, ?, ?)'),
    reset: db.prepare('SELECT * FROM resets WHERE token_hash = ?'),
    deleteResets: db.prepare('DELETE FROM resets WHERE user_id = ?'),
    record: db.prepare('SELECT updated_at FROM records WHERE user_id = ? AND collection = ? AND id = ?'),
    nextSeq: db.prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM records'),
    upsert: db.prepare(`INSERT INTO records VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id, collection, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, seq = excluded.seq`),
    conflict: db.prepare('INSERT INTO conflicts VALUES (?, ?, ?, ?, ?)'),
    changes: db.prepare('SELECT collection, data, seq FROM records WHERE user_id = ? AND seq > ? ORDER BY seq'),
  };

  const newSession = userId => {
    const token = crypto.randomBytes(32).toString('base64url');
    q.insertSession.run(sha256(token), userId, Date.now());
    return token;
  };

  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set('Access-Control-Allow-Origin', corsOrigin);
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.set('Access-Control-Allow-Methods', 'GET, POST, DELETE');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  app.use(express.json({ limit: '10mb' }));

  const fail = (res, status, error) => res.status(status).json({ error });
  const validEmail = e => typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254;
  const validPassword = p => typeof p === 'string' && p.length >= 8 && p.length <= 200;

  // Every data endpoint goes through this (NFR-21).
  function auth(req, res, next) {
    const token = (req.get('Authorization') ?? '').replace(/^Bearer /, '');
    const s = token && q.session.get(sha256(token));
    if (!s) return fail(res, 401, 'unauthorized');
    if (Date.now() - s.last_used > SESSION_IDLE_MS) {
      q.deleteSession.run(s.token_hash);
      return fail(res, 401, 'session_expired');
    }
    q.touchSession.run(Date.now(), s.token_hash);
    req.userId = s.user_id;
    req.tokenHash = s.token_hash;
    next();
  }

  app.get('/health', (_req, res) => res.json({ ok: true }));

  app.post('/auth/register', (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const { password } = req.body ?? {};
    if (!validEmail(email)) return fail(res, 400, 'invalid_email');
    if (!validPassword(password)) return fail(res, 400, 'weak_password');
    if (q.userByEmail.get(email)) return fail(res, 409, 'email_taken');
    const { lastInsertRowid } = q.insertUser.run(email, hashPassword(password), Date.now());
    res.json({ email, token: newSession(Number(lastInsertRowid)) });
  });

  app.post('/auth/login', (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const user = q.userByEmail.get(email);
    if (!user || typeof req.body?.password !== 'string' || !verifyPassword(req.body.password, user.password)) {
      return fail(res, 401, 'invalid_credentials');
    }
    res.json({ email, token: newSession(user.id) });
  });

  app.post('/auth/logout', auth, (req, res) => {
    q.deleteSession.run(req.tokenHash);
    res.json({ ok: true });
  });

  // Always answers ok, so the endpoint does not reveal which emails have accounts.
  app.post('/auth/forgot', (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const user = q.userByEmail.get(email);
    if (user) {
      const token = crypto.randomBytes(24).toString('base64url');
      q.insertReset.run(sha256(token), user.id, Date.now() + RESET_TTL_MS);
      sendEmail(`[email to ${email}] Your password reset code: ${token} (valid for 1 hour)`);
    }
    res.json({ ok: true });
  });

  app.post('/auth/reset', (req, res) => {
    const { token, password } = req.body ?? {};
    const r = typeof token === 'string' && q.reset.get(sha256(token.trim()));
    if (!r || r.expires < Date.now()) return fail(res, 400, 'invalid_token');
    if (!validPassword(password)) return fail(res, 400, 'weak_password');
    q.setPassword.run(hashPassword(password), r.user_id);
    q.deleteResets.run(r.user_id);
    q.revokeAll.run(r.user_id); // NFR-22: password change revokes all sessions
    res.json({ ok: true });
  });

  // FR-35 / TR-9: removes the user and, by cascade, every record, session and conflict.
  app.delete('/account', auth, (req, res) => {
    q.deleteUser.run(req.userId);
    res.json({ ok: true });
  });

  /**
   * Push local changes and pull everything newer than the client's cursor.
   * Last write wins per record by the client's updatedAt.
   */
  app.post('/sync', auth, (req, res) => {
    const { cursor = 0, changes = {} } = req.body ?? {};
    if (typeof cursor !== 'number' || typeof changes !== 'object' || changes === null) return fail(res, 400, 'bad_request');
    const now = Date.now();
    db.exec('BEGIN');
    try {
      for (const [collection, list] of Object.entries(changes)) {
        if (!COLLECTIONS.has(collection) || !Array.isArray(list)) throw new Error('bad_collection');
        for (const r of list) {
          if (typeof r !== 'object' || r === null || typeof r.id !== 'string' || r.id.length > 100 || !Number.isFinite(r.updatedAt)) {
            throw new Error('bad_record');
          }
          const json = JSON.stringify(r);
          const existing = q.record.get(req.userId, collection, r.id);
          if (existing && existing.updated_at === r.updatedAt) continue; // echo of a version we already have
          if (existing && existing.updated_at > r.updatedAt) {
            q.conflict.run(req.userId, collection, r.id, cipher.seal(json), now);
            continue;
          }
          q.upsert.run(req.userId, collection, r.id, cipher.seal(json), r.updatedAt, q.nextSeq.get().n);
        }
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      return fail(res, 400, e.message);
    }
    const out = {};
    let next = cursor;
    for (const row of q.changes.all(req.userId, cursor)) {
      (out[row.collection] ??= []).push(JSON.parse(cipher.open(row.data)));
      next = row.seq;
    }
    res.json({ cursor: next, changes: out });
  });

  app.use((err, _req, res, _next) => {
    console.error(err);
    fail(res, err.status ?? 500, err.type === 'entity.parse.failed' ? 'bad_json' : 'server_error');
  });

  return { app, db };
}
