import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import type { Config } from './config.ts';
import { type DB, tx } from './db.ts';
import type { Mailer } from './mailer.ts';
import {
  decrypt,
  encrypt,
  hashPassword,
  hashToken,
  isValidEmail,
  newToken,
  normalizeEmail,
  passwordProblem,
  verifyPassword,
} from './security.ts';

const COLLECTIONS = new Set(['exercises', 'templates', 'sessions', 'bodyweight', 'settings']);
const DAY = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 30 * 60 * 1000;
const SYNC_PAGE = 1000;
const MAX_CHANGES_PER_REQUEST = 5000;

interface UserRow {
  id: string;
  email: string;
  password_hash: string | null;
  provider: string;
  created_at: number;
  password_changed_at: number;
}

interface AuthedRequest extends Request {
  user?: UserRow;
  tokenHash?: string;
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Fixed-window in-memory rate limiter for auth endpoints (brute-force protection). */
function rateLimit(limit: number, windowMs: number) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (req: Request, _res: Response, next: NextFunction) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.reset < now) hits.set(key, { count: 1, reset: now + windowMs });
    else if (++h.count > limit) return next(new HttpError(429, 'Too many requests, try again later'));
    if (hits.size > 10000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    next();
  };
}

export interface AppDeps {
  config: Config;
  db: DB;
  mailer: Mailer;
  now?: () => number;
  log?: (line: string) => void;
}

export function createApp({ config, db, mailer, now = Date.now, log = console.log }: AppDeps) {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  // Request log without bodies or personal data (NFR-26, NFR-35).
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => log(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - start}ms`));
    next();
  });

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    if (config.requireHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      if (!req.secure) return next(new HttpError(403, 'HTTPS required'));
    }
    next();
  });

  app.use(cors({ origin: config.corsOrigins, methods: ['GET', 'POST', 'DELETE'], maxAge: 600 }));
  app.use(express.json({ limit: '10mb' }));

  // ---------- helpers ----------
  const q = {
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    userById: db.prepare('SELECT * FROM users WHERE id = ?'),
    insertUser: db.prepare(
      'INSERT INTO users (id, email, password_hash, provider, created_at, password_changed_at) VALUES (?, ?, ?, ?, ?, ?)',
    ),
    insertSession: db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, last_used_at) VALUES (?, ?, ?, ?)'),
    session: db.prepare('SELECT * FROM sessions WHERE token_hash = ?'),
    touchSession: db.prepare('UPDATE sessions SET last_used_at = ? WHERE token_hash = ?'),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    deleteUserSessions: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
    deleteOtherSessions: db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?'),
    setPassword: db.prepare('UPDATE users SET password_hash = ?, password_changed_at = ? WHERE id = ?'),
    insertReset: db.prepare('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)'),
    reset: db.prepare('SELECT * FROM password_resets WHERE token_hash = ?'),
    useResets: db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ?'),
    record: db.prepare('SELECT * FROM records WHERE user_id = ? AND collection = ? AND id = ?'),
    upsertRecord: db.prepare(
      `INSERT INTO records (user_id, collection, id, updated_at, deleted, seq, data) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, collection, id) DO UPDATE SET updated_at = excluded.updated_at, deleted = excluded.deleted, seq = excluded.seq, data = excluded.data`,
    ),
    maxSeq: db.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM records WHERE user_id = ?'),
    changesSince: db.prepare('SELECT * FROM records WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?'),
    allRecords: db.prepare('SELECT * FROM records WHERE user_id = ? ORDER BY collection, updated_at'),
    insertConflict: db.prepare(
      'INSERT INTO conflicts (user_id, collection, record_id, created_at, data) VALUES (?, ?, ?, ?, ?)',
    ),
    conflicts: db.prepare('SELECT * FROM conflicts WHERE user_id = ? ORDER BY id'),
    deleteUser: db.prepare('DELETE FROM users WHERE id = ?'),
  };

  const aad = (userId: string, collection: string, id: string) => `${userId}/${collection}/${id}`;
  const seal = (userId: string, collection: string, id: string, value: unknown) =>
    encrypt(config.encryptionKey, JSON.stringify(value), aad(userId, collection, id));
  const open = (userId: string, collection: string, id: string, blob: Uint8Array) =>
    decrypt(config.encryptionKey, blob, aad(userId, collection, id));

  function startSession(userId: string): string {
    const token = newToken();
    const t = now();
    q.insertSession.run(hashToken(token), userId, t, t);
    return token;
  }

  const publicUser = (u: UserRow) => ({ id: u.id, email: u.email, provider: u.provider, createdAt: u.created_at });

  /** Every data endpoint requires a valid, unexpired session (NFR-21, NFR-22). */
  function requireAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
    const header = req.get('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) return next(new HttpError(401, 'Not signed in'));
    const th = hashToken(token);
    const s = q.session.get(th) as { user_id: string; created_at: number; last_used_at: number } | undefined;
    const t = now();
    if (!s) return next(new HttpError(401, 'Session expired'));
    if (t - s.last_used_at > config.sessionIdleDays * DAY || t - s.created_at > config.sessionMaxDays * DAY) {
      q.deleteSession.run(th);
      return next(new HttpError(401, 'Session expired'));
    }
    const user = q.userById.get(s.user_id) as UserRow | undefined;
    if (!user) return next(new HttpError(401, 'Session expired'));
    if (t - s.last_used_at > 60_000) q.touchSession.run(t, th);
    req.user = user;
    req.tokenHash = th;
    next();
  }

  const authLimiter = rateLimit(20, 60_000);
  const str = (v: unknown) => (typeof v === 'string' ? v : '');

  // ---------- routes ----------
  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/auth/register', authLimiter, async (req, res) => {
    const email = normalizeEmail(str(req.body?.email));
    const password = req.body?.password;
    if (!isValidEmail(email)) throw new HttpError(400, 'Enter a valid email address');
    const problem = passwordProblem(password);
    if (problem) throw new HttpError(400, problem);
    if (q.userByEmail.get(email)) throw new HttpError(409, 'An account with this email already exists');
    const hash = await hashPassword(password);
    const id = randomUUID();
    const t = now();
    try {
      q.insertUser.run(id, email, hash, 'password', t, t);
    } catch (e) {
      // Two simultaneous registrations for one email: the UNIQUE constraint decides.
      if (String((e as Error).message).includes('UNIQUE')) throw new HttpError(409, 'An account with this email already exists');
      throw e;
    }
    const user = q.userById.get(id) as unknown as UserRow;
    res.status(201).json({ token: startSession(id), user: publicUser(user) });
  });

  app.post('/auth/login', authLimiter, async (req, res) => {
    const email = normalizeEmail(str(req.body?.email));
    const user = q.userByEmail.get(email) as UserRow | undefined;
    // Always run a hash to keep timing similar for unknown emails.
    const ok = await verifyPassword(str(req.body?.password), user?.password_hash ?? 'scrypt$16384$8$1$AAAA$AAAA');
    if (!user || !ok) throw new HttpError(401, 'Wrong email or password');
    res.json({ token: startSession(user.id), user: publicUser(user) });
  });

  /**
   * Development stand-in for "Sign in with Apple / Google" (NFR-20). In production this
   * endpoint must verify the provider's ID token instead; it is disabled unless
   * MOCK_PLATFORM_SIGN_IN is on.
   */
  app.post('/auth/platform', authLimiter, (req, res) => {
    if (!config.mockPlatformSignIn) throw new HttpError(404, 'Not available');
    const provider = str(req.body?.provider);
    if (provider !== 'apple' && provider !== 'google') throw new HttpError(400, 'Unknown provider');
    const email = normalizeEmail(str(req.body?.email));
    if (!isValidEmail(email)) throw new HttpError(400, 'Enter a valid email address');
    let user = q.userByEmail.get(email) as UserRow | undefined;
    // Never sign into an account created another way just because the email matches.
    if (user && user.provider !== provider) {
      throw new HttpError(409, 'An account with this email already exists. Sign in with the method you used before.');
    }
    if (!user) {
      const id = randomUUID();
      const t = now();
      q.insertUser.run(id, email, null, provider, t, t);
      user = q.userById.get(id) as unknown as UserRow;
    }
    res.json({ token: startSession(user.id), user: publicUser(user) });
  });

  app.post('/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    q.deleteSession.run(req.tokenHash!);
    res.json({ ok: true });
  });

  app.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: publicUser(req.user!) });
  });

  /** Password reset request (FR-32). Responds the same whether or not the email exists. */
  app.post('/auth/forgot-password', authLimiter, async (req, res) => {
    const email = normalizeEmail(str(req.body?.email));
    const user = q.userByEmail.get(email) as UserRow | undefined;
    if (user) {
      const token = newToken();
      q.insertReset.run(hashToken(token), user.id, now() + RESET_TTL_MS);
      // Not awaited, so the response time does not reveal whether the account exists.
      void mailer.send({
        to: user.email,
        subject: 'Reset your password',
        text:
          `Someone asked to reset the password for your workout app account.\n\n` +
          `Open this link within 30 minutes to choose a new password:\n${config.appUrl}/reset-password?token=${token}\n\n` +
          `Or paste this reset code in the app: ${token}\n\nIf this wasn't you, ignore this email.`,
        })
        .catch((e) => console.error('[mailer] failed to send reset email', e));
    }
    res.json({ ok: true });
  });

  app.post('/auth/reset-password', authLimiter, async (req, res) => {
    const token = str(req.body?.token).trim();
    const problem = passwordProblem(req.body?.password);
    if (problem) throw new HttpError(400, problem);
    const r = q.reset.get(hashToken(token)) as { user_id: string; expires_at: number; used: number } | undefined;
    if (!r || r.used || r.expires_at < now()) throw new HttpError(400, 'This reset link is invalid or has expired');
    const hash = await hashPassword(req.body.password);
    tx(db, () => {
      q.setPassword.run(hash, now(), r.user_id);
      q.useResets.run(r.user_id);
      // Revoke every session on password change (NFR-22).
      q.deleteUserSessions.run(r.user_id);
    });
    const user = q.userById.get(r.user_id) as unknown as UserRow;
    res.json({ token: startSession(user.id), user: publicUser(user) });
  });

  app.post('/auth/change-password', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.password_hash && !(await verifyPassword(str(req.body?.currentPassword), user.password_hash))) {
      throw new HttpError(401, 'Current password is wrong');
    }
    const problem = passwordProblem(req.body?.newPassword);
    if (problem) throw new HttpError(400, problem);
    const hash = await hashPassword(req.body.newPassword);
    tx(db, () => {
      q.setPassword.run(hash, now(), user.id);
      q.deleteOtherSessions.run(user.id, req.tokenHash!);
    });
    res.json({ ok: true });
  });

  /**
   * Two-way sync (TR-3, NFR-12, NFR-14). See app/src/core/sync.ts for the model.
   * A conflict is a record that another device changed after this client's cursor
   * and that this client also changed. The newer edit wins; the other is archived.
   */
  app.post('/sync', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const cursor = Number(req.body?.cursor ?? 0);
    const changes: unknown = req.body?.changes ?? [];
    if (!Number.isFinite(cursor) || cursor < 0) throw new HttpError(400, 'Invalid cursor');
    if (!Array.isArray(changes) || changes.length > MAX_CHANGES_PER_REQUEST) throw new HttpError(400, 'Invalid changes');

    const result = tx(db, () => {
      let seq = (q.maxSeq.get(userId) as { m: number }).m;
      let conflicts = 0;
      const written = new Set<string>();
      for (const c of changes as Array<Record<string, unknown>>) {
        const collection = str(c?.collection);
        const id = str(c?.id);
        const updatedAt = Number(c?.updatedAt);
        const data = c?.data as Record<string, unknown> | undefined;
        if (!COLLECTIONS.has(collection) || !id || id.length > 100 || !Number.isFinite(updatedAt)) {
          throw new HttpError(400, 'Invalid change record');
        }
        if (!data || typeof data !== 'object' || data.id !== id || Number(data.updatedAt) !== updatedAt) {
          throw new HttpError(400, 'Invalid change record');
        }
        const json = JSON.stringify(data);
        const current = q.record.get(userId, collection, id) as
          | { updated_at: number; seq: number; data: Uint8Array }
          | undefined;
        const currentJson = current ? open(userId, collection, id, current.data) : null;
        if (currentJson === json) continue;
        const incomingWins = !current || updatedAt > current.updated_at;
        if (current && current.seq > cursor) {
          // Concurrent edit: keep the losing version in the conflict archive.
          conflicts++;
          const loser = incomingWins ? currentJson! : json;
          q.insertConflict.run(userId, collection, id, now(), seal(userId, `conflict:${collection}`, id, JSON.parse(loser)));
        }
        if (incomingWins) {
          seq++;
          q.upsertRecord.run(userId, collection, id, updatedAt, data.deleted ? 1 : 0, seq, seal(userId, collection, id, data));
          written.add(`${collection}/${id}`);
        }
      }
      const rows = q.changesSince.all(userId, cursor, SYNC_PAGE) as Array<{
        collection: string;
        id: string;
        updated_at: number;
        deleted: number;
        seq: number;
        data: Uint8Array;
      }>;
      const more = rows.length === SYNC_PAGE;
      const newCursor = more ? rows[rows.length - 1].seq : seq;
      return {
        cursor: newCursor,
        more,
        conflicts,
        changes: rows
          .filter((r) => !written.has(`${r.collection}/${r.id}`))
          .map((r) => ({
            collection: r.collection,
            id: r.id,
            updatedAt: r.updated_at,
            deleted: !!r.deleted,
            data: JSON.parse(open(userId, r.collection, r.id, r.data)),
          })),
      };
    });
    res.json(result);
  });

  /** Data access / portability request (NFR-24). */
  app.get('/account/export', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const records: Record<string, unknown[]> = {};
    for (const r of q.allRecords.all(user.id) as Array<{ collection: string; id: string; data: Uint8Array }>) {
      (records[r.collection] ??= []).push(JSON.parse(open(user.id, r.collection, r.id, r.data)));
    }
    const conflicts = (q.conflicts.all(user.id) as Array<{ collection: string; record_id: string; created_at: number; data: Uint8Array }>).map(
      (c) => ({
        collection: c.collection,
        recordId: c.record_id,
        archivedAt: new Date(c.created_at).toISOString(),
        data: JSON.parse(open(user.id, `conflict:${c.collection}`, c.record_id, c.data)),
      }),
    );
    res.setHeader('Content-Disposition', 'attachment; filename="workout-account-export.json"');
    res.json({ exportedAt: new Date(now()).toISOString(), user: publicUser(user), records, conflicts });
  });

  /** Deletes the account and all associated data (FR-35, TR-9). */
  app.delete('/account', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (req.body?.confirm !== true) throw new HttpError(400, 'Confirmation required');
    if (user.password_hash && !(await verifyPassword(str(req.body?.password), user.password_hash))) {
      throw new HttpError(401, 'Password is wrong');
    }
    // ON DELETE CASCADE removes sessions, resets, records and conflicts.
    q.deleteUser.run(user.id);
    res.json({ ok: true });
  });

  app.use((_req, _res, next) => next(new HttpError(404, 'Not found')));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    const e = err as { type?: string; status?: number; stack?: string };
    if (e?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    if (e?.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large' });
    console.error('[error]', e?.stack ?? err);
    res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}
