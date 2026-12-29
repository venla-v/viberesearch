import crypto from 'node:crypto';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { Config } from './config.ts';
import { tx, type DB } from './db.ts';
import { consoleMailer, type Mailer } from './mailer.ts';
import { resolve, validateIncoming, type Incoming, type Kind, type Rec } from './merge.ts';
import {
  getDummyHash,
  hashPassword,
  normalizeEmail,
  randomToken,
  sha256,
  validatePassword,
  verifyPassword,
  type Cipher,
} from './security.ts';

const DAY = 86_400_000;
const MAX_CHANGES = 5000;

interface Deps {
  db: DB;
  config: Config;
  cipher: Cipher;
  mailer?: Mailer;
  now?: () => number;
}

interface AuthedRequest extends Request {
  userId?: string;
  tokenHash?: string;
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Handler = (req: AuthedRequest, res: Response) => Promise<unknown> | unknown;
const wrap = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req as AuthedRequest, res)).catch(next);
};

/** Small fixed-window rate limiter for auth endpoints (brute-force protection). */
function rateLimiter(limit: number, windowMs: number, now: () => number) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (req: Request, _res: Response, next: NextFunction) => {
    const key = `${req.ip}:${req.path}`;
    const t = now();
    const h = hits.get(key);
    if (!h || h.reset < t) {
      hits.set(key, { count: 1, reset: t + windowMs });
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset < t) hits.delete(k);
      return next();
    }
    if (++h.count > limit) return next(new HttpError(429, 'Too many attempts, please try again later'));
    next();
  };
}

export function createApp(deps: Deps) {
  const { db, config, cipher } = deps;
  const mailer = deps.mailer ?? consoleMailer;
  const now = deps.now ?? Date.now;
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    if (config.tlsCertFile) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    next();
  });

  // Request log without bodies, query strings or tokens (NFR-26, NFR-35)
  if (config.logRequests) {
    app.use((req, res, next) => {
      const start = process.hrtime.bigint();
      res.on('finish', () => {
        const ms = Number(process.hrtime.bigint() - start) / 1e6;
        console.log(JSON.stringify({ t: new Date().toISOString(), method: req.method, path: req.path, status: res.statusCode, ms: Math.round(ms) }));
      });
      next();
    });
  }

  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || config.corsOrigins.includes('*') || config.corsOrigins.includes(origin)),
      allowedHeaders: ['Content-Type', 'Authorization'],
      methods: ['GET', 'POST', 'DELETE'],
    }),
  );
  app.use(express.json({ limit: '10mb' }));

  // ---------- sessions (NFR-21, NFR-22) ----------

  const q = {
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    userById: db.prepare('SELECT id, email, created_at, password_hash FROM users WHERE id = ?'),
    insertUser: db.prepare('INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)'),
    insertSession: db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, last_used_at) VALUES (?, ?, ?, ?)'),
    session: db.prepare('SELECT * FROM sessions WHERE token_hash = ?'),
    touchSession: db.prepare('UPDATE sessions SET last_used_at = ? WHERE token_hash = ?'),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    deleteUserSessions: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
    deleteOtherSessions: db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?'),
    setPassword: db.prepare('UPDATE users SET password_hash = ? WHERE id = ?'),
    insertReset: db.prepare('INSERT INTO reset_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)'),
    reset: db.prepare('SELECT * FROM reset_tokens WHERE token_hash = ?'),
    useReset: db.prepare('UPDATE reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL'),
    identity: db.prepare('SELECT user_id FROM identities WHERE provider = ? AND subject = ?'),
    insertIdentity: db.prepare('INSERT OR IGNORE INTO identities (provider, subject, user_id) VALUES (?, ?, ?)'),
    providers: db.prepare('SELECT provider FROM identities WHERE user_id = ?'),
    nextSeq: db.prepare('UPDATE users SET seq = seq + 1 WHERE id = ? RETURNING seq'),
    record: db.prepare('SELECT * FROM records WHERE user_id = ? AND kind = ? AND id = ?'),
    upsertRecord: db.prepare(
      `INSERT INTO records (user_id, kind, id, updated_at, deleted_at, seq, payload) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, kind, id) DO UPDATE SET updated_at = excluded.updated_at, deleted_at = excluded.deleted_at, seq = excluded.seq, payload = excluded.payload`,
    ),
    recordsSince: db.prepare('SELECT * FROM records WHERE user_id = ? AND seq > ? ORDER BY seq'),
    allRecords: db.prepare('SELECT * FROM records WHERE user_id = ? ORDER BY kind, updated_at'),
    maxSeq: db.prepare('SELECT seq FROM users WHERE id = ?'),
    deleteUser: db.prepare('DELETE FROM users WHERE id = ?'),
  };

  function issueSession(userId: string) {
    const token = randomToken();
    const t = now();
    q.insertSession.run(sha256(token), userId, t, t);
    return token;
  }

  function publicUser(userId: string) {
    const u = q.userById.get(userId) as { id: string; email: string; created_at: number; password_hash: string | null } | undefined;
    if (!u) throw new HttpError(404, 'User not found');
    const providers = (q.providers.all(userId) as Array<{ provider: string }>).map((p) => p.provider);
    return { id: u.id, email: u.email, createdAt: u.created_at, hasPassword: !!u.password_hash, providers };
  }

  /** Every data request is authorised against a live session (NFR-21). */
  function requireAuth(req: Request, _res: Response, next: NextFunction) {
    const m = /^Bearer (.+)$/.exec(req.header('authorization') ?? '');
    if (!m) throw new HttpError(401, 'Not signed in');
    const tokenHash = sha256(m[1]);
    const s = q.session.get(tokenHash) as { user_id: string; created_at: number; last_used_at: number } | undefined;
    const t = now();
    if (!s) throw new HttpError(401, 'Session expired, please sign in again');
    if (t - s.last_used_at > config.sessionIdleDays * DAY || t - s.created_at > config.sessionMaxDays * DAY) {
      q.deleteSession.run(tokenHash);
      throw new HttpError(401, 'Session expired, please sign in again');
    }
    if (t - s.last_used_at > 60_000) q.touchSession.run(t, tokenHash);
    (req as AuthedRequest).userId = s.user_id;
    (req as AuthedRequest).tokenHash = tokenHash;
    next();
  }
  const authed = (fn: Handler) => [requireAuth, wrap(fn)];

  const limiter = rateLimiter(config.authRateLimit, 15 * 60_000, now);

  // ---------- routes ----------

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post(
    '/auth/register',
    limiter,
    wrap(async (req, res) => {
      const email = normalizeEmail(req.body?.email);
      if (!email) throw new HttpError(400, 'Enter a valid email address');
      const pwErr = validatePassword(req.body?.password);
      if (pwErr) throw new HttpError(400, pwErr);
      if (q.userByEmail.get(email)) throw new HttpError(409, 'An account with this email already exists');
      const hash = await hashPassword(req.body.password);
      const id = crypto.randomUUID();
      q.insertUser.run(id, email, hash, now());
      res.status(201).json({ token: issueSession(id), user: publicUser(id) });
    }),
  );

  app.post(
    '/auth/login',
    limiter,
    wrap(async (req, res) => {
      const email = normalizeEmail(req.body?.email);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const u = email ? (q.userByEmail.get(email) as { id: string; password_hash: string | null } | undefined) : undefined;
      const ok = await verifyPassword(password, u?.password_hash ?? (await getDummyHash()));
      if (!u || !u.password_hash || !ok) throw new HttpError(401, 'Wrong email or password');
      res.json({ token: issueSession(u.id), user: publicUser(u.id) });
    }),
  );

  /**
   * Apple / Google sign-in (NFR-20). In development the mock provider accepts
   * an email address and treats it as verified. A production deployment must
   * verify the provider's ID token instead (see README).
   */
  app.post(
    '/auth/oauth/:provider',
    limiter,
    wrap(async (req, res) => {
      const provider = String(req.params.provider);
      if (!['google', 'apple'].includes(provider)) throw new HttpError(404, 'Unknown provider');
      if (!config.mockOAuth) throw new HttpError(501, `${provider} sign-in is not configured on this server`);
      const email = normalizeEmail(req.body?.email);
      if (!email) throw new HttpError(400, 'Enter a valid email address');
      const subject = `mock:${email}`;
      let userId = (q.identity.get(provider, subject) as { user_id: string } | undefined)?.user_id;
      if (!userId) {
        const existing = q.userByEmail.get(email) as { id: string } | undefined;
        userId = existing?.id ?? crypto.randomUUID();
        if (!existing) q.insertUser.run(userId, email, null, now());
        q.insertIdentity.run(provider, subject, userId);
      }
      res.json({ token: issueSession(userId), user: publicUser(userId) });
    }),
  );

  app.post(
    '/auth/logout',
    ...authed((req, res) => {
      q.deleteSession.run(req.tokenHash!);
      res.json({ ok: true });
    }),
  );

  app.post(
    '/auth/forgot-password',
    limiter,
    wrap(async (req, res) => {
      const email = normalizeEmail(req.body?.email);
      const u = email ? (q.userByEmail.get(email) as { id: string } | undefined) : undefined;
      if (u && email) {
        const token = randomToken();
        q.insertReset.run(sha256(token), u.id, now() + config.resetTokenMinutes * 60_000);
        const link = `${config.appUrl.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(token)}`;
        await mailer.send({
          to: email,
          subject: 'Reset your LiftLog password',
          text: `Someone asked to reset the password for your LiftLog account.\n\nOpen this link to choose a new password (valid ${config.resetTokenMinutes} minutes):\n${link}\n\nReset code: ${token}\n\nIf you did not ask for this, ignore this email.`,
        });
      }
      // Same answer whether or not the account exists (no account enumeration).
      res.json({ ok: true });
    }),
  );

  app.post(
    '/auth/reset-password',
    limiter,
    wrap(async (req, res) => {
      const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
      const pwErr = validatePassword(req.body?.password);
      if (pwErr) throw new HttpError(400, pwErr);
      const r = token ? (q.reset.get(sha256(token)) as { user_id: string; expires_at: number; used_at: number | null } | undefined) : undefined;
      if (!r || r.used_at != null || r.expires_at < now()) throw new HttpError(400, 'This reset link is invalid or has expired');
      const hash = await hashPassword(req.body.password);
      tx(db, () => {
        q.setPassword.run(hash, r.user_id);
        q.useReset.run(now(), r.user_id);
        q.deleteUserSessions.run(r.user_id); // revoke all sessions (NFR-22)
      });
      res.json({ ok: true });
    }),
  );

  app.post(
    '/auth/change-password',
    limiter,
    ...authed(async (req, res) => {
      const u = q.userById.get(req.userId!) as { password_hash: string | null };
      if (u.password_hash && !(await verifyPassword(String(req.body?.currentPassword ?? ''), u.password_hash))) {
        throw new HttpError(401, 'Current password is wrong');
      }
      const pwErr = validatePassword(req.body?.newPassword);
      if (pwErr) throw new HttpError(400, pwErr);
      q.setPassword.run(await hashPassword(req.body.newPassword), req.userId!);
      q.deleteOtherSessions.run(req.userId!, req.tokenHash!); // sign out other devices
      res.json({ ok: true });
    }),
  );

  app.get(
    '/me',
    ...authed((req, res) => {
      res.json({ user: publicUser(req.userId!) });
    }),
  );

  // ---------- sync (TR-3, NFR-12, NFR-14, NFR-31) ----------

  type Row = { kind: Kind; id: string; updated_at: number; deleted_at: number | null; seq: number; payload: string };
  const aad = (userId: string, kind: string, id: string) => `${userId}:${kind}:${id}`;
  const decode = (userId: string, row: Row): Rec => ({
    kind: row.kind,
    id: row.id,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    data: JSON.parse(cipher.decrypt(row.payload, aad(userId, row.kind, row.id))),
  });
  const write = (userId: string, r: Rec) => {
    const { seq } = q.nextSeq.get(userId) as { seq: number };
    q.upsertRecord.run(userId, r.kind, r.id, r.updatedAt, r.deletedAt, seq, cipher.encrypt(JSON.stringify(r.data), aad(userId, r.kind, r.id)));
  };

  app.post(
    '/sync',
    ...authed((req, res) => {
      const userId = req.userId!;
      const since = Number(req.body?.since ?? 0);
      if (!Number.isFinite(since) || since < 0) throw new HttpError(400, 'invalid cursor');
      const changes: unknown[] = Array.isArray(req.body?.changes) ? req.body.changes : [];
      if (changes.length > MAX_CHANGES) throw new HttpError(413, `At most ${MAX_CHANGES} changes per request`);
      for (const c of changes) {
        const err = validateIncoming(c);
        if (err) throw new HttpError(400, `Invalid change: ${err}`);
      }
      let conflicts = 0;
      const touched = new Set<string>();
      const result = tx(db, () => {
        for (const c of changes as Incoming[]) {
          const row = q.record.get(userId, c.kind, c.id) as Row | undefined;
          const existing = row ? decode(userId, row) : null;
          const r = resolve(existing, { ...c, deletedAt: c.deletedAt ?? null, baseUpdatedAt: c.baseUpdatedAt ?? null });
          if (r.conflict) conflicts++;
          if (r.store) write(userId, r.store);
          for (const x of r.extra) {
            write(userId, x);
          }
          touched.add(`${c.kind}:${c.id}`);
        }
        const rows = q.recordsSince.all(userId, since) as Row[];
        const out = new Map<string, Rec>();
        for (const row of rows) out.set(`${row.kind}:${row.id}`, decode(userId, row));
        // Always echo the canonical version of pushed records (even when the server copy won).
        for (const key of touched) {
          if (out.has(key)) continue;
          const [kind, ...rest] = key.split(':');
          const row = q.record.get(userId, kind, rest.join(':')) as Row | undefined;
          if (row) out.set(key, decode(userId, row));
        }
        const cursor = (q.maxSeq.get(userId) as { seq: number }).seq;
        return { cursor, records: [...out.values()] };
      });
      res.json({ ...result, conflicts });
    }),
  );

  // ---------- GDPR: export and deletion (FR-35, NFR-24, TR-9) ----------

  app.get(
    '/account/export',
    ...authed((req, res) => {
      const rows = q.allRecords.all(req.userId!) as Row[];
      res.setHeader('Content-Disposition', 'attachment; filename="liftlog-export.json"');
      res.json({
        exportedAt: new Date(now()).toISOString(),
        user: publicUser(req.userId!),
        records: rows.map((r) => decode(req.userId!, r)),
      });
    }),
  );

  app.delete(
    '/account',
    ...authed((req, res) => {
      if (req.body?.confirm !== 'DELETE') throw new HttpError(400, 'Confirmation required');
      // ON DELETE CASCADE removes records, sessions, identities and reset tokens.
      q.deleteUser.run(req.userId!);
      res.json({ ok: true });
    }),
  );

  app.use((_req, _res, next) => next(new HttpError(404, 'Not found')));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    const e = err as { type?: string; status?: number };
    if (e?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON' });
      return;
    }
    if (e?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request too large' });
      return;
    }
    console.error('[error]', err);
    res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}
