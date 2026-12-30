import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import type { Config } from './config.ts';
import { HttpError, rateLimiter, readJson, sendJson } from './http.ts';
import { COLLECTIONS, decideMerge, type IncomingRecord, type StoredRecord } from './merge.ts';
import { decrypt, encrypt, hashPassword, newToken, sha256, verifyPassword } from './security.ts';

export interface Mailer {
  send(to: string, subject: string, text: string): void;
}

export const consoleMailer: Mailer = {
  send(to, subject, text) {
    console.log(`\n=== EMAIL (console stand-in) ===\nTo: ${to}\nSubject: ${subject}\n\n${text}\n================================\n`);
  },
};

interface Ctx {
  req: IncomingMessage;
  res: ServerResponse;
  body: any;
  userId?: string;
  tokenHash?: string;
}

type Handler = (ctx: Ctx) => Promise<unknown> | unknown;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESET_TTL_MS = 60 * 60 * 1000;

function requireEmail(v: unknown): string {
  const email = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email) || email.length > 254) throw new HttpError(400, 'A valid email is required');
  return email;
}

function requirePassword(v: unknown): string {
  if (typeof v !== 'string' || v.length < 8 || v.length > 200) {
    throw new HttpError(400, 'Password must be 8–200 characters');
  }
  return v;
}

export function createApp(config: Config, db: DatabaseSync, mailer: Mailer = consoleMailer) {
  const authLimit = rateLimiter(config.authRateLimit, 60_000);
  const key = config.encryptionKey;

  const q = {
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    userById: db.prepare('SELECT * FROM users WHERE id = ?'),
    insertUser: db.prepare('INSERT INTO users (id, email, password_hash, provider, created_at) VALUES (?, ?, ?, ?, ?)'),
    setPassword: db.prepare('UPDATE users SET password_hash = ? WHERE id = ?'),
    deleteUser: db.prepare('DELETE FROM users WHERE id = ?'),
    insertSession: db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, last_used_at) VALUES (?, ?, ?, ?)'),
    session: db.prepare('SELECT * FROM sessions WHERE token_hash = ?'),
    touchSession: db.prepare('UPDATE sessions SET last_used_at = ? WHERE token_hash = ?'),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    deleteUserSessions: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
    insertReset: db.prepare('INSERT INTO reset_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)'),
    reset: db.prepare('SELECT * FROM reset_tokens WHERE token_hash = ?'),
    deleteResets: db.prepare('DELETE FROM reset_tokens WHERE user_id = ?'),
    record: db.prepare('SELECT rev, updated_at, deleted, data FROM records WHERE user_id = ? AND collection = ? AND id = ?'),
    upsertRecord: db.prepare(`INSERT INTO records (user_id, collection, id, rev, updated_at, deleted, data)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id, collection, id) DO UPDATE SET rev = excluded.rev, updated_at = excluded.updated_at,
      deleted = excluded.deleted, data = excluded.data`),
    recordsSince: db.prepare('SELECT collection, id, rev, updated_at, deleted, data FROM records WHERE user_id = ? AND rev > ? ORDER BY rev'),
    bumpRev: db.prepare('UPDATE users SET rev = rev + 1 WHERE id = ? RETURNING rev'),
    userRev: db.prepare('SELECT rev FROM users WHERE id = ?'),
  };

  function createSession(userId: string) {
    const token = newToken();
    const now = Date.now();
    q.insertSession.run(sha256(token), userId, now, now);
    return token;
  }

  function publicUser(u: any) {
    return { id: u.id, email: u.email, provider: u.provider, hasPassword: !!u.password_hash };
  }

  function authenticate(ctx: Ctx) {
    const header = ctx.req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) throw new HttpError(401, 'Not signed in');
    const tokenHash = sha256(token);
    const s: any = q.session.get(tokenHash);
    const now = Date.now();
    if (!s || now - s.last_used_at > config.sessionIdleMs || now - s.created_at > config.sessionMaxMs) {
      if (s) q.deleteSession.run(tokenHash);
      throw new HttpError(401, 'Session expired');
    }
    q.touchSession.run(now, tokenHash);
    ctx.userId = s.user_id;
    ctx.tokenHash = tokenHash;
  }

  function limit(ctx: Ctx) {
    const ip = ctx.req.socket.remoteAddress ?? 'unknown';
    if (!authLimit(ip)) throw new HttpError(429, 'Too many attempts, try again in a minute');
  }

  function decodeRow(r: any) {
    return {
      collection: r.collection,
      id: r.id,
      rev: r.rev,
      updatedAt: r.updated_at,
      deleted: !!r.deleted,
      data: r.data ? JSON.parse(decrypt(key, r.data)) : null,
    };
  }

  function validateChange(c: any): IncomingRecord {
    if (!c || typeof c !== 'object') throw new HttpError(400, 'Invalid change');
    if (!COLLECTIONS.includes(c.collection)) throw new HttpError(400, `Unknown collection ${c.collection}`);
    if (typeof c.id !== 'string' || !c.id || c.id.length > 100) throw new HttpError(400, 'Invalid record id');
    const deleted = !!c.deleted;
    if (!deleted && (typeof c.data !== 'object' || c.data === null || Array.isArray(c.data))) {
      throw new HttpError(400, 'Record data must be an object');
    }
    return {
      collection: c.collection,
      id: c.id,
      baseRev: Number.isInteger(c.baseRev) ? c.baseRev : 0,
      updatedAt: Number.isFinite(c.updatedAt) ? c.updatedAt : Date.now(),
      deleted,
      data: deleted ? null : c.data,
    };
  }

  const routes: Record<string, Handler> = {
    'GET /health': () => ({ ok: true, mockOAuth: config.mockOAuth }),

    'POST /auth/register': async (ctx) => {
      limit(ctx);
      const email = requireEmail(ctx.body.email);
      const password = requirePassword(ctx.body.password);
      if (q.userByEmail.get(email)) throw new HttpError(409, 'An account with this email already exists');
      const id = randomUUID();
      q.insertUser.run(id, email, await hashPassword(password), 'password', Date.now());
      return { token: createSession(id), user: publicUser(q.userById.get(id)) };
    },

    'POST /auth/login': async (ctx) => {
      limit(ctx);
      const email = requireEmail(ctx.body.email);
      const password = typeof ctx.body.password === 'string' ? ctx.body.password : '';
      const user: any = q.userByEmail.get(email);
      const ok = user?.password_hash ? await verifyPassword(password, user.password_hash) : false;
      if (!ok) throw new HttpError(401, 'Wrong email or password');
      return { token: createSession(user.id), user: publicUser(user) };
    },

    'POST /auth/oauth': (ctx) => {
      limit(ctx);
      // Local stand-in: accepts "mock:<email>" as the identity token. Real Apple/Google
      // verification (JWKS signature + audience check) is not implemented.
      if (!config.mockOAuth) throw new HttpError(501, 'Platform sign-in is not configured on this server');
      const provider = ctx.body.provider;
      if (provider !== 'google' && provider !== 'apple') throw new HttpError(400, 'Unknown provider');
      const idToken = String(ctx.body.idToken ?? '');
      if (!idToken.startsWith('mock:')) throw new HttpError(401, 'Invalid identity token');
      const email = requireEmail(idToken.slice(5));
      let user: any = q.userByEmail.get(email);
      if (!user) {
        const id = randomUUID();
        q.insertUser.run(id, email, null, provider, Date.now());
        user = q.userById.get(id);
      }
      return { token: createSession(user.id), user: publicUser(user) };
    },

    'POST /auth/logout': (ctx) => {
      authenticate(ctx);
      q.deleteSession.run(ctx.tokenHash!);
      return { ok: true };
    },

    'POST /auth/forgot': (ctx) => {
      limit(ctx);
      const email = requireEmail(ctx.body.email);
      const user: any = q.userByEmail.get(email);
      if (user) {
        const token = newToken();
        q.insertReset.run(sha256(token), user.id, Date.now() + RESET_TTL_MS);
        mailer.send(email, 'Reset your GymLog password',
          `Use this code in the app to set a new password (valid for 1 hour):\n\n${token}\n\n` +
          `Or open: ${config.appUrl}/account/reset?token=${encodeURIComponent(token)}\n\n` +
          `If you did not ask for this, ignore this email.`);
      }
      // Same answer either way, so the endpoint does not reveal which emails have accounts.
      return { ok: true };
    },

    'POST /auth/reset': async (ctx) => {
      limit(ctx);
      const token = String(ctx.body.token ?? '').trim();
      const password = requirePassword(ctx.body.password);
      const row: any = token ? q.reset.get(sha256(token)) : undefined;
      if (!row || row.expires_at < Date.now()) throw new HttpError(400, 'This reset code is invalid or has expired');
      q.setPassword.run(await hashPassword(password), row.user_id);
      q.deleteResets.run(row.user_id);
      q.deleteUserSessions.run(row.user_id); // revoke every session (NFR-22)
      return { ok: true };
    },

    'POST /auth/change-password': async (ctx) => {
      authenticate(ctx);
      const user: any = q.userById.get(ctx.userId!);
      if (user.password_hash && !(await verifyPassword(String(ctx.body.currentPassword ?? ''), user.password_hash))) {
        throw new HttpError(401, 'Current password is wrong');
      }
      q.setPassword.run(await hashPassword(requirePassword(ctx.body.newPassword)), user.id);
      q.deleteUserSessions.run(user.id);
      return { token: createSession(user.id) };
    },

    'GET /me': (ctx) => {
      authenticate(ctx);
      return { user: publicUser(q.userById.get(ctx.userId!)) };
    },

    'DELETE /me': async (ctx) => {
      authenticate(ctx);
      const user: any = q.userById.get(ctx.userId!);
      if (user.password_hash && !(await verifyPassword(String(ctx.body.password ?? ''), user.password_hash))) {
        throw new HttpError(401, 'Password is wrong');
      }
      q.deleteUser.run(user.id); // cascades to sessions, reset tokens and all records (TR-9, FR-35)
      return { ok: true };
    },

    'GET /export': (ctx) => {
      authenticate(ctx);
      const user: any = q.userById.get(ctx.userId!);
      const records = q.recordsSince.all(ctx.userId!, 0).map(decodeRow).filter((r) => !r.deleted);
      return { exportedAt: new Date().toISOString(), user: publicUser(user), records };
    },

    'POST /sync': (ctx) => {
      authenticate(ctx);
      const userId = ctx.userId!;
      const since = Number.isInteger(ctx.body.since) ? ctx.body.since : 0;
      const changes: IncomingRecord[] = (Array.isArray(ctx.body.changes) ? ctx.body.changes : []).map(validateChange);
      const conflicts: { collection: string; id: string; copyId: string }[] = [];
      // Records the client sent but the server kept its own version of: return the server
      // version so the client converges even when it already pulled that revision.
      const notWritten: IncomingRecord[] = [];

      db.exec('BEGIN IMMEDIATE');
      try {
        for (const c of changes) {
          const row: any = q.record.get(userId, c.collection, c.id);
          const existing: StoredRecord | undefined = row && {
            rev: row.rev,
            updatedAt: row.updated_at,
            deleted: !!row.deleted,
            data: row.data ? JSON.parse(decrypt(key, row.data)) : null,
          };
          const decision = decideMerge(existing, c);
          if (decision.action !== 'write') notWritten.push(c);
          if (decision.action === 'skip') continue;
          const rev = (q.bumpRev.get(userId) as any).rev;
          if (decision.action === 'write') {
            q.upsertRecord.run(userId, c.collection, c.id, rev, c.updatedAt, c.deleted ? 1 : 0,
              c.data ? encrypt(key, JSON.stringify(c.data)) : null);
          } else {
            const copyId = randomUUID();
            q.upsertRecord.run(userId, c.collection, copyId, rev, c.updatedAt, 0,
              encrypt(key, JSON.stringify({ ...decision.data, id: copyId })));
            conflicts.push({ collection: c.collection, id: c.id, copyId });
          }
        }
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
      const rev = (q.userRev.get(userId) as any).rev;
      const out = q.recordsSince.all(userId, since).map(decodeRow);
      const seen = new Set(out.map((r) => `${r.collection}/${r.id}`));
      for (const c of notWritten) {
        if (seen.has(`${c.collection}/${c.id}`)) continue;
        const row: any = q.record.get(userId, c.collection, c.id);
        if (row) out.push(decodeRow({ ...row, collection: c.collection, id: c.id }));
      }
      return { rev, changes: out, conflicts };
    },
  };

  return async function handle(req: IncomingMessage, res: ServerResponse) {
    const origin = req.headers.origin;
    if (origin && config.corsOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    const handler = routes[`${req.method} ${path}`];
    try {
      if (!handler) throw new HttpError(404, 'Not found');
      const ctx: Ctx = { req, res, body: req.method === 'GET' ? {} : await readJson(req) };
      sendJson(res, 200, await handler(ctx));
    } catch (e) {
      if (e instanceof HttpError) {
        sendJson(res, e.status, { error: e.message });
      } else {
        const errorId = randomUUID().slice(0, 8);
        console.error(`[error ${errorId}] ${req.method} ${path}`, e); // NFR-35: logged for monitoring
        sendJson(res, 500, { error: 'Something went wrong on the server', errorId });
      }
    }
  };
}
