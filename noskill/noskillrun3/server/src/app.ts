import express, { type NextFunction, type Request, type Response } from 'express';
import type { Config } from './config.ts';
import { nextSeq, transaction, type Db } from './db.ts';
import type { Mailer } from './mailer.ts';
import { MockIdentityVerifier, UnconfiguredIdentityVerifier, type IdentityVerifier, type Provider } from './oauth.ts';
import {
  decrypt,
  encrypt,
  getDummyHash,
  hashPassword,
  hashToken,
  newId,
  newToken,
  verifyPassword,
} from './security.ts';

export const RECORD_TYPES = ['exercise', 'template', 'workout', 'bodyweight', 'settings'] as const;
type RecordType = (typeof RECORD_TYPES)[number];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;
const MAX_CHANGES_PER_SYNC = 500;
const PULL_PAGE_SIZE = 1000;
const MAX_RECORD_BYTES = 256 * 1024;

export interface Deps {
  db: Db;
  config: Config;
  mailer: Mailer;
  verifier?: IdentityVerifier;
  now?: () => number;
}

class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message?: string) {
    super(message ?? code);
    this.status = status;
    this.code = code;
  }
}

interface AuthedRequest extends Request {
  userId?: string;
  tokenHash?: string;
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string | null;
  created_at: number;
}

interface RecordRow {
  type: RecordType;
  id: string;
  data: string | null;
  updated_at: number;
  deleted: number;
  seq: number;
}

export interface ChangeIn {
  type: RecordType;
  id: string;
  updatedAt: number;
  deleted: boolean;
  data: unknown;
}

function asyncHandler(fn: (req: AuthedRequest, res: Response) => Promise<void> | void) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as AuthedRequest, res)).catch(next);
  };
}

function normaliseEmail(v: unknown): string {
  if (typeof v !== 'string') throw new HttpError(400, 'invalid_email');
  const email = v.trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) throw new HttpError(400, 'invalid_email');
  return email;
}

function validatePassword(v: unknown): string {
  if (typeof v !== 'string' || v.length < MIN_PASSWORD) throw new HttpError(400, 'weak_password');
  if (v.length > MAX_PASSWORD) throw new HttpError(400, 'invalid_password');
  return v;
}

function parseChange(c: unknown): ChangeIn {
  if (!c || typeof c !== 'object') throw new HttpError(400, 'invalid_change');
  const o = c as Record<string, unknown>;
  if (!RECORD_TYPES.includes(o.type as RecordType)) throw new HttpError(400, 'invalid_change');
  if (typeof o.id !== 'string' || o.id.length === 0 || o.id.length > 100) throw new HttpError(400, 'invalid_change');
  if (typeof o.updatedAt !== 'number' || !Number.isFinite(o.updatedAt)) throw new HttpError(400, 'invalid_change');
  const deleted = o.deleted === true;
  if (!deleted && (o.data === null || typeof o.data !== 'object')) throw new HttpError(400, 'invalid_change');
  return { type: o.type as RecordType, id: o.id, updatedAt: o.updatedAt, deleted, data: deleted ? null : o.data };
}

/** Simple fixed-window in-memory rate limiter for auth endpoints. */
function rateLimiter(limit: Config['rateLimit']) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!limit) return next();
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.reset < now) {
      hits.set(key, { count: 1, reset: now + limit.windowMs });
      return next();
    }
    entry.count++;
    if (entry.count > limit.max) return next(new HttpError(429, 'rate_limited'));
    next();
  };
}

export function createApp(deps: Deps) {
  const { db, config, mailer } = deps;
  const now = deps.now ?? (() => Date.now());
  const verifier =
    deps.verifier ?? (config.mockOAuth ? new MockIdentityVerifier() : new UnconfiguredIdentityVerifier());
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use(express.json({ limit: '10mb' }));

  // Security headers and CORS.
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    if (config.env === 'production') res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    const origin = req.headers.origin;
    if (origin && config.corsOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const limited = rateLimiter(config.rateLimit);

  // --- helpers -------------------------------------------------------------

  function createSession(userId: string): string {
    const token = newToken();
    const t = now();
    db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at) VALUES (?, ?, ?, ?)').run(
      hashToken(token),
      userId,
      t,
      t,
    );
    return token;
  }

  function sessionResponse(user: { id: string; email: string }, token: string) {
    return { token, user: { id: user.id, email: user.email } };
  }

  /** Every data endpoint requires a valid, non-expired session (NFR-21, NFR-22). */
  function requireAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
    const header = req.headers.authorization ?? '';
    const m = /^Bearer (.+)$/.exec(header);
    if (!m) return next(new HttpError(401, 'unauthorized'));
    const tokenHash = hashToken(m[1] as string);
    const row = db
      .prepare('SELECT user_id, created_at, last_seen_at FROM sessions WHERE token_hash = ?')
      .get(tokenHash) as { user_id: string; created_at: number; last_seen_at: number } | undefined;
    const t = now();
    if (!row || t - row.last_seen_at > config.sessionIdleMs || t - row.created_at > config.sessionMaxMs) {
      if (row) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      return next(new HttpError(401, 'session_expired'));
    }
    // Throttle writes: refresh last-seen at most once a minute.
    if (t - row.last_seen_at > 60_000) {
      db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').run(t, tokenHash);
    }
    req.userId = row.user_id;
    req.tokenHash = tokenHash;
    next();
  }

  function getUser(id: string): UserRow | undefined {
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  }

  function encodeData(data: unknown): string | null {
    if (data === null || data === undefined) return null;
    const json = JSON.stringify(data);
    if (json.length > MAX_RECORD_BYTES) throw new HttpError(413, 'record_too_large');
    return encrypt(config.encryptionKey, json);
  }

  function decodeData(data: string | null): unknown {
    return data === null ? null : JSON.parse(decrypt(config.encryptionKey, data));
  }

  function rowToChange(r: RecordRow) {
    return {
      type: r.type,
      id: r.id,
      updatedAt: r.updated_at,
      deleted: r.deleted === 1,
      data: decodeData(r.data),
      seq: r.seq,
    };
  }

  // --- public endpoints ----------------------------------------------------

  app.get('/api/health', (_req, res) => {
    db.prepare('SELECT 1').get();
    res.json({ ok: true });
  });

  app.get('/api/config', (_req, res) => {
    res.json({ mockOAuth: config.mockOAuth, providers: config.mockOAuth ? ['apple', 'google'] : [] });
  });

  app.post(
    '/api/auth/register',
    limited,
    asyncHandler(async (req, res) => {
      const email = normaliseEmail(req.body?.email);
      const password = validatePassword(req.body?.password);
      if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new HttpError(409, 'email_taken');
      const user = { id: newId(), email };
      const hash = await hashPassword(password);
      db.prepare('INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)').run(
        user.id,
        email,
        hash,
        now(),
      );
      res.status(201).json(sessionResponse(user, createSession(user.id)));
    }),
  );

  app.post(
    '/api/auth/login',
    limited,
    asyncHandler(async (req, res) => {
      const email = normaliseEmail(req.body?.email);
      const password = typeof req.body?.password === 'string' ? (req.body.password as string) : '';
      const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
      const ok = await verifyPassword(password, user?.password_hash ?? (await getDummyHash()));
      if (!user || !user.password_hash || !ok) throw new HttpError(401, 'invalid_credentials');
      res.json(sessionResponse(user, createSession(user.id)));
    }),
  );

  app.post(
    '/api/auth/oauth',
    limited,
    asyncHandler(async (req, res) => {
      const provider = req.body?.provider as Provider;
      if (provider !== 'apple' && provider !== 'google') throw new HttpError(400, 'invalid_provider');
      const idToken = typeof req.body?.idToken === 'string' ? (req.body.idToken as string) : '';
      const identity = await verifier.verify(provider, idToken);
      if (!identity) throw new HttpError(401, 'invalid_identity');
      const user = transaction(db, () => {
        const linked = db
          .prepare(
            'SELECT u.* FROM identities i JOIN users u ON u.id = i.user_id WHERE i.provider = ? AND i.subject = ?',
          )
          .get(provider, identity.subject) as UserRow | undefined;
        if (linked) return linked;
        let existing = db.prepare('SELECT * FROM users WHERE email = ?').get(identity.email) as UserRow | undefined;
        if (!existing) {
          existing = { id: newId(), email: identity.email, password_hash: null, created_at: now() };
          db.prepare('INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, NULL, ?)').run(
            existing.id,
            existing.email,
            existing.created_at,
          );
        }
        db.prepare('INSERT INTO identities (provider, subject, user_id) VALUES (?, ?, ?)').run(
          provider,
          identity.subject,
          existing.id,
        );
        return existing;
      });
      res.json(sessionResponse(user, createSession(user.id)));
    }),
  );

  app.post(
    '/api/auth/forgot-password',
    limited,
    asyncHandler(async (req, res) => {
      const email = normaliseEmail(req.body?.email);
      const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
      if (user) {
        const token = newToken();
        db.prepare('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
          hashToken(token),
          user.id,
          now() + config.resetTokenMs,
        );
        const link = `${config.appUrl.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(token)}`;
        await mailer.send({
          to: user.email,
          subject: 'Reset your password',
          text: `Someone asked to reset the password for your gym workout app account.\n\nOpen this link to choose a new password (valid for ${Math.round(
            config.resetTokenMs / 60000,
          )} minutes):\n${link}\n\nOr paste this code in the app: ${token}\n\nIf this wasn't you, you can ignore this email.`,
        });
      }
      // Same response whether or not the account exists (no account enumeration).
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/auth/reset-password',
    limited,
    asyncHandler(async (req, res) => {
      const token = typeof req.body?.token === 'string' ? (req.body.token as string).trim() : '';
      const password = validatePassword(req.body?.password);
      const row = db.prepare('SELECT * FROM password_resets WHERE token_hash = ?').get(hashToken(token)) as
        { token_hash: string; user_id: string; expires_at: number; used: number } | undefined;
      if (!row || row.used || row.expires_at < now()) throw new HttpError(400, 'invalid_or_expired_token');
      const hash = await hashPassword(password);
      transaction(db, () => {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, row.user_id);
        db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ?').run(row.user_id);
        // Revoke every existing session on password change (NFR-22).
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
      });
      res.json({ ok: true });
    }),
  );

  // --- authenticated endpoints ----------------------------------------------

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash as string);
    res.json({ ok: true });
  });

  app.post('/api/auth/logout-all', requireAuth, (req: AuthedRequest, res) => {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.userId as string);
    res.json({ ok: true });
  });

  app.get('/api/me', requireAuth, (req: AuthedRequest, res) => {
    const user = getUser(req.userId as string);
    if (!user) throw new HttpError(401, 'unauthorized');
    res.json({ id: user.id, email: user.email, createdAt: user.created_at, hasPassword: !!user.password_hash });
  });

  /**
   * Two-way sync. The client pushes its pending changes and receives every
   * change after its cursor. Conflicts are resolved last-writer-wins by the
   * record's modification time; the losing version is archived in
   * record_history rather than discarded (NFR-14).
   */
  app.post(
    '/api/sync',
    requireAuth,
    asyncHandler((req, res) => {
      const userId = req.userId as string;
      const since = Number(req.body?.since ?? 0);
      if (!Number.isInteger(since) || since < 0) throw new HttpError(400, 'invalid_cursor');
      const rawChanges = Array.isArray(req.body?.changes) ? (req.body.changes as unknown[]) : [];
      if (rawChanges.length > MAX_CHANGES_PER_SYNC) throw new HttpError(413, 'too_many_changes');
      const changes = rawChanges.map(parseChange);

      const rejected: Array<{ type: RecordType; id: string }> = [];
      transaction(db, () => {
        const select = db.prepare('SELECT * FROM records WHERE user_id = ? AND type = ? AND id = ?');
        const archive = db.prepare(
          'INSERT INTO record_history (user_id, type, id, data, updated_at, deleted, reason, archived_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        );
        const upsert = db.prepare(`
          INSERT INTO records (user_id, type, id, data, updated_at, deleted, seq) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (user_id, type, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at,
            deleted = excluded.deleted, seq = excluded.seq`);
        for (const c of changes) {
          const existing = select.get(userId, c.type, c.id) as RecordRow | undefined;
          const encoded = encodeData(c.data);
          if (existing && existing.updated_at > c.updatedAt) {
            archive.run(userId, c.type, c.id, encoded, c.updatedAt, c.deleted ? 1 : 0, 'rejected_older', now());
            rejected.push({ type: c.type, id: c.id });
            continue;
          }
          if (existing && !existing.deleted) {
            archive.run(userId, c.type, c.id, existing.data, existing.updated_at, existing.deleted, 'replaced', now());
          }
          upsert.run(userId, c.type, c.id, encoded, c.updatedAt, c.deleted ? 1 : 0, nextSeq(db));
        }
      });

      const rows = db
        .prepare('SELECT * FROM records WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?')
        .all(userId, since, PULL_PAGE_SIZE + 1) as unknown as RecordRow[];
      const hasMore = rows.length > PULL_PAGE_SIZE;
      const page = rows.slice(0, PULL_PAGE_SIZE);
      // Rejected records must reach the client even if its cursor is past them.
      const extra = rejected
        .map((r) => select1(r.type, r.id))
        .filter((r): r is RecordRow => !!r && !page.some((p) => p.type === r.type && p.id === r.id));
      function select1(type: string, id: string) {
        return db.prepare('SELECT * FROM records WHERE user_id = ? AND type = ? AND id = ?').get(userId, type, id) as
          RecordRow | undefined;
      }
      const cursor = page.length ? (page[page.length - 1] as RecordRow).seq : since;
      res.json({
        changes: [...page, ...extra].map(rowToChange),
        cursor,
        hasMore,
        rejected,
      });
    }),
  );

  /** Full copy of the user's server-side data (GDPR right of access, NFR-24). */
  app.get('/api/me/export', requireAuth, (req: AuthedRequest, res) => {
    const user = getUser(req.userId as string);
    if (!user) throw new HttpError(401, 'unauthorized');
    const rows = db
      .prepare('SELECT * FROM records WHERE user_id = ? AND deleted = 0 ORDER BY type, updated_at')
      .all(user.id) as unknown as RecordRow[];
    res.setHeader('Content-Disposition', 'attachment; filename="workout-data.json"');
    res.json({
      account: { id: user.id, email: user.email, createdAt: new Date(user.created_at).toISOString() },
      records: rows.map((r) => ({ type: r.type, id: r.id, updatedAt: r.updated_at, data: decodeData(r.data) })),
    });
  });

  /** Deletes the account and all associated data (FR-35, TR-9). */
  app.delete('/api/me', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId as string;
    transaction(db, () => {
      for (const table of ['record_history', 'records', 'sessions', 'password_resets', 'identities']) {
        db.prepare(`DELETE FROM ${table} WHERE user_id = ?`).run(userId);
      }
      db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    });
    res.json({ ok: true });
  });

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'not_found')));

  // Error handler: log server errors (NFR-35) without leaking details to clients.
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.code });
      return;
    }
    const e = err as { type?: string; status?: number };
    if (e?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'invalid_json' });
      return;
    }
    if (e?.type === 'entity.too.large') {
      res.status(413).json({ error: 'payload_too_large' });
      return;
    }
    console.error(`[error] ${req.method} ${req.path}`, err);
    res.status(500).json({ error: 'internal_error' });
  });

  return app;
}
