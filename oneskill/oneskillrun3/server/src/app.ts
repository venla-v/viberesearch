import crypto from 'node:crypto';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { Config } from './config.ts';
import { type DB, tx } from './db.ts';
import { consoleMailer, type Mailer } from './email.ts';
import { decrypt, encrypt, hashPassword, randomCode, randomToken, sha256, verifyPassword } from './security.ts';

const COLLECTIONS = new Set(['exercises', 'templates', 'workouts', 'bodyweights', 'settings']);
const DAY = 86400000;
const RESET_TTL_MS = 30 * 60000;
const RESET_MAX_ATTEMPTS = 5;
const MIN_PASSWORD = 8;

interface AuthedRequest extends Request {
  userId?: string;
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Simple fixed-window in-memory rate limiter for auth endpoints (single instance). */
function rateLimit(max: number, windowMs: number) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (req: Request, _res: Response, next: NextFunction) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.reset < now) hits.set(key, { n: 1, reset: now + windowMs });
    else if (++h.n > max) return next(new HttpError(429, 'Too many attempts. Try again later.'));
    next();
  };
}

const normEmail = (e: unknown) => (typeof e === 'string' ? e.trim().toLowerCase() : '');
const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254;

function requirePassword(p: unknown): string {
  if (typeof p !== 'string' || p.length < MIN_PASSWORD || p.length > 200) {
    throw new HttpError(400, `Password must be ${MIN_PASSWORD}–200 characters.`);
  }
  return p;
}

interface WireRecord {
  collection: string;
  id: string;
  updatedAt: number;
  deletedAt: number | null;
  data: Record<string, unknown>;
}

function validateRecord(r: unknown): WireRecord {
  const x = r as WireRecord;
  if (
    !x ||
    typeof x !== 'object' ||
    !COLLECTIONS.has(x.collection) ||
    typeof x.id !== 'string' ||
    x.id.length === 0 ||
    x.id.length > 100 ||
    !Number.isFinite(x.updatedAt) ||
    !(x.deletedAt === null || x.deletedAt === undefined || Number.isFinite(x.deletedAt)) ||
    !x.data ||
    typeof x.data !== 'object' ||
    x.data.id !== x.id
  ) {
    throw new HttpError(400, 'Invalid sync record');
  }
  return { ...x, deletedAt: x.deletedAt ?? null };
}

export function createApp(db: DB, config: Config, mailer: Mailer = consoleMailer) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
    });
    if (config.production) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });
  app.use(cors({ origin: config.corsOrigins, allowedHeaders: ['Content-Type', 'Authorization'] }));
  app.use(express.json({ limit: '10mb' }));

  const key = config.encryptionKey;
  const aad = (userId: string, collection: string, id: string) => `${userId}/${collection}/${id}`;

  // ---------- sessions (NFR-22) ----------
  function createSession(userId: string): string {
    const token = randomToken();
    const now = Date.now();
    db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, last_used_at) VALUES (?, ?, ?, ?)').run(
      sha256(token),
      userId,
      now,
      now,
    );
    return token;
  }

  function auth(req: AuthedRequest, _res: Response, next: NextFunction) {
    const h = req.get('authorization') ?? '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : '';
    if (!token) return next(new HttpError(401, 'Not signed in'));
    const hash = sha256(token);
    const s = db.prepare('SELECT user_id, created_at, last_used_at FROM sessions WHERE token_hash = ?').get(hash) as
      | { user_id: string; created_at: number; last_used_at: number }
      | undefined;
    const now = Date.now();
    if (
      !s ||
      now - s.last_used_at > config.sessionIdleDays * DAY ||
      now - s.created_at > config.sessionMaxDays * DAY
    ) {
      if (s) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash);
      return next(new HttpError(401, 'Session expired. Please sign in again.'));
    }
    db.prepare('UPDATE sessions SET last_used_at = ? WHERE token_hash = ?').run(now, hash);
    req.userId = s.user_id;
    next();
  }

  const getUser = (id: string) =>
    db.prepare('SELECT id, email, password_hash, created_at FROM users WHERE id = ?').get(id) as
      | { id: string; email: string; password_hash: string; created_at: number }
      | undefined;

  const wrap =
    (fn: (req: AuthedRequest, res: Response) => Promise<unknown> | unknown) =>
    (req: AuthedRequest, res: Response, next: NextFunction) =>
      Promise.resolve(fn(req, res)).catch(next);

  const authLimiter = rateLimit(20, 15 * 60000);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post(
    '/api/auth/register',
    authLimiter,
    wrap(async (req, res) => {
      const email = normEmail(req.body?.email);
      if (!validEmail(email)) throw new HttpError(400, 'Enter a valid email address.');
      const password = requirePassword(req.body?.password);
      if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
        throw new HttpError(409, 'An account with this email already exists.');
      }
      const id = crypto.randomUUID();
      db.prepare('INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)').run(
        id,
        email,
        await hashPassword(password),
        Date.now(),
      );
      res.status(201).json({ token: createSession(id), user: { id, email } });
    }),
  );

  app.post(
    '/api/auth/login',
    authLimiter,
    wrap(async (req, res) => {
      const email = normEmail(req.body?.email);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const u = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(email) as
        | { id: string; password_hash: string }
        | undefined;
      // Same error for unknown email and wrong password (no account enumeration).
      if (!u || !(await verifyPassword(password, u.password_hash))) {
        throw new HttpError(401, 'Email or password is incorrect.');
      }
      res.json({ token: createSession(u.id), user: { id: u.id, email } });
    }),
  );

  app.post(
    '/api/auth/logout',
    auth,
    wrap((req, res) => {
      const token = (req.get('authorization') ?? '').slice(7);
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
      res.json({ ok: true });
    }),
  );

  // FR-32: password reset via emailed one-time code.
  app.post(
    '/api/auth/forgot',
    authLimiter,
    wrap(async (req, res) => {
      const email = normEmail(req.body?.email);
      const u = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
      if (u) {
        const code = randomCode();
        db.prepare(
          'INSERT OR REPLACE INTO password_resets (user_id, code_hash, expires_at, attempts) VALUES (?, ?, ?, 0)',
        ).run(u.id, sha256(code), Date.now() + RESET_TTL_MS);
        await mailer.send(
          email,
          'Reset your LiftLog password',
          `Your password reset code is: ${code}\n\nIt expires in 30 minutes. If you did not ask for this, ignore this email.`,
        );
      }
      // Always the same response, whether or not the account exists.
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/auth/reset',
    authLimiter,
    wrap(async (req, res) => {
      const email = normEmail(req.body?.email);
      const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
      const password = requirePassword(req.body?.password);
      const bad = new HttpError(400, 'The code is invalid or has expired.');
      const u = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
      if (!u) throw bad;
      const r = db.prepare('SELECT code_hash, expires_at, attempts FROM password_resets WHERE user_id = ?').get(u.id) as
        | { code_hash: string; expires_at: number; attempts: number }
        | undefined;
      if (!r || r.expires_at < Date.now() || r.attempts >= RESET_MAX_ATTEMPTS) throw bad;
      const normalized = code.includes('-') ? code : `${code.slice(0, 4)}-${code.slice(4)}`;
      if (sha256(normalized) !== r.code_hash) {
        db.prepare('UPDATE password_resets SET attempts = attempts + 1 WHERE user_id = ?').run(u.id);
        throw bad;
      }
      const hash = await hashPassword(password);
      tx(db, () => {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, u.id);
        db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(u.id);
        // Revoke every existing session on password change (NFR-22).
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
      });
      res.json({ token: createSession(u.id), user: { id: u.id, email } });
    }),
  );

  app.post(
    '/api/auth/change-password',
    auth,
    wrap(async (req, res) => {
      const u = getUser(req.userId!)!;
      if (!(await verifyPassword(String(req.body?.currentPassword ?? ''), u.password_hash))) {
        throw new HttpError(401, 'Current password is incorrect.');
      }
      const hash = await hashPassword(requirePassword(req.body?.newPassword));
      tx(db, () => {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, u.id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
      });
      res.json({ token: createSession(u.id), user: { id: u.id, email: u.email } });
    }),
  );

  app.get(
    '/api/me',
    auth,
    wrap((req, res) => {
      const u = getUser(req.userId!)!;
      res.json({ user: { id: u.id, email: u.email, createdAt: u.created_at } });
    }),
  );

  // ---------- sync (TR-3, NFR-12, NFR-14, NFR-21) ----------
  app.post(
    '/api/sync',
    auth,
    wrap((req, res) => {
      const userId = req.userId!;
      const cursor = Number(req.body?.cursor ?? 0);
      const changes: unknown[] = Array.isArray(req.body?.changes) ? req.body.changes : [];
      if (!Number.isFinite(cursor) || changes.length > 10000) throw new HttpError(400, 'Invalid sync request');
      const records = changes.map(validateRecord);

      const result = tx(db, () => {
        const accepted: { collection: string; id: string; updatedAt: number }[] = [];
        const conflicts: WireRecord[] = [];
        const acceptedSeqs = new Set<number>();
        const getStored = db.prepare(
          'SELECT updated_at, deleted_at, data FROM records WHERE user_id = ? AND collection = ? AND id = ?',
        );
        const bump = db.prepare('UPDATE users SET seq = seq + 1 WHERE id = ? RETURNING seq');
        const upsert = db.prepare(
          `INSERT INTO records (user_id, collection, id, updated_at, deleted_at, seq, data) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (user_id, collection, id) DO UPDATE SET
             updated_at = excluded.updated_at, deleted_at = excluded.deleted_at, seq = excluded.seq, data = excluded.data`,
        );
        for (const r of records) {
          const stored = getStored.get(userId, r.collection, r.id) as
            | { updated_at: number; deleted_at: number | null; data: string }
            | undefined;
          if (stored && stored.updated_at > r.updatedAt) {
            conflicts.push({
              collection: r.collection,
              id: r.id,
              updatedAt: stored.updated_at,
              deletedAt: stored.deleted_at,
              data: JSON.parse(decrypt(stored.data, key, aad(userId, r.collection, r.id))),
            });
            continue;
          }
          const { seq } = bump.get(userId) as { seq: number };
          upsert.run(
            userId,
            r.collection,
            r.id,
            r.updatedAt,
            r.deletedAt,
            seq,
            encrypt(JSON.stringify(r.data), key, aad(userId, r.collection, r.id)),
          );
          acceptedSeqs.add(seq);
          accepted.push({ collection: r.collection, id: r.id, updatedAt: r.updatedAt });
        }
        const rows = db
          .prepare('SELECT collection, id, updated_at, deleted_at, seq, data FROM records WHERE user_id = ? AND seq > ? ORDER BY seq')
          .all(userId, cursor) as {
          collection: string;
          id: string;
          updated_at: number;
          deleted_at: number | null;
          seq: number;
          data: string;
        }[];
        const pulled: WireRecord[] = rows
          .filter((row) => !acceptedSeqs.has(row.seq))
          .map((row) => ({
            collection: row.collection,
            id: row.id,
            updatedAt: row.updated_at,
            deletedAt: row.deleted_at,
            data: JSON.parse(decrypt(row.data, key, aad(userId, row.collection, row.id))),
          }));
        const { seq } = db.prepare('SELECT seq FROM users WHERE id = ?').get(userId) as { seq: number };
        return { accepted, conflicts, changes: pulled, cursor: seq };
      });
      res.json(result);
    }),
  );

  // ---------- GDPR: access/export and deletion (NFR-24, FR-35, TR-9) ----------
  app.get(
    '/api/account/export',
    auth,
    wrap((req, res) => {
      const userId = req.userId!;
      const u = getUser(userId)!;
      const rows = db
        .prepare('SELECT collection, id, data FROM records WHERE user_id = ? AND deleted_at IS NULL ORDER BY collection, id')
        .all(userId) as { collection: string; id: string; data: string }[];
      const data: Record<string, unknown[]> = {};
      for (const r of rows) {
        (data[r.collection] ??= []).push(JSON.parse(decrypt(r.data, key, aad(userId, r.collection, r.id))));
      }
      res.set('Content-Disposition', 'attachment; filename="liftlog-export.json"');
      res.json({ exportedAt: new Date().toISOString(), account: { email: u.email, createdAt: new Date(u.created_at).toISOString() }, data });
    }),
  );

  app.delete(
    '/api/account',
    auth,
    wrap(async (req, res) => {
      const u = getUser(req.userId!)!;
      if (!(await verifyPassword(String(req.body?.password ?? ''), u.password_hash))) {
        throw new HttpError(401, 'Password is incorrect.');
      }
      // ON DELETE CASCADE removes sessions, resets and all records.
      db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
      console.log(JSON.stringify({ level: 'info', event: 'account_deleted', at: new Date().toISOString() }));
      res.json({ ok: true });
    }),
  );

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));

  // Error handler: log server errors (NFR-35) without request bodies (no personal data in logs).
  app.use((err: Error & { status?: number; type?: string }, req: Request, res: Response, _next: NextFunction) => {
    const status = err instanceof HttpError ? err.status : err.type === 'entity.parse.failed' ? 400 : err.status ?? 500;
    if (status >= 500) {
      console.error(JSON.stringify({ level: 'error', path: req.path, message: err.message, stack: err.stack }));
    }
    res.status(status).json({ error: status >= 500 ? 'Something went wrong.' : err.message });
  });

  return app;
}
