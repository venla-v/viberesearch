import express, { type NextFunction, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import type { Config } from './config.ts';
import { type DB, tx } from './db.ts';
import type { Mailer } from './mailer.ts';
import { type Provider, verifyIdToken } from './oauth.ts';
import { RateLimiter } from './rateLimit.ts';
import {
  DUMMY_HASH,
  hashPassword,
  isValidEmail,
  normalizeEmail,
  passwordProblem,
  randomCode,
  randomToken,
  sha256,
  verifyPassword,
} from './security.ts';
import { SyncStore, validateChanges } from './sync.ts';

interface AuthedRequest extends Request {
  userId?: string;
  tokenHash?: string;
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string | null;
  google_sub: string | null;
  apple_sub: string | null;
  created_at: number;
}

const RESET_TTL_MS = 30 * 60 * 1000;
const RESET_MAX_ATTEMPTS = 5;

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface AppDeps {
  config: Config;
  db: DB;
  mailer: Mailer;
  now?: () => number;
  log?: (entry: Record<string, unknown>) => void;
}

export function createApp({ config, db, mailer, now = Date.now, log = defaultLog }: AppDeps) {
  const app = express();
  const store = new SyncStore(db, config.encryptionKey);
  const authLimiter = new RateLimiter(config.authRateLimit, 15 * 60 * 1000);
  const resetLimiter = new RateLimiter(5, 60 * 60 * 1000);

  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use(express.json({ limit: '10mb' }));

  // Security headers and CORS (browser access is limited to configured origins).
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    if (config.production) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    const origin = req.headers.origin;
    if (origin && config.corsOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') return void res.status(204).end();
    next();
  });

  // Request logging without bodies or personal data (NFR-26, NFR-35).
  app.use((req, res, next) => {
    const start = now();
    res.on('finish', () => {
      if (res.statusCode >= 500 || process.env.LOG_REQUESTS === '1')
        log({ level: res.statusCode >= 500 ? 'error' : 'info', method: req.method, path: req.path, status: res.statusCode, ms: now() - start });
    });
    next();
  });

  const findUserByEmail = (email: string) =>
    db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
  const findUser = (id: string) => db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;

  function createSession(userId: string): string {
    const token = randomToken();
    const t = now();
    db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at) VALUES (?, ?, ?, ?)').run(
      sha256(token),
      userId,
      t,
      t,
    );
    return token;
  }

  function publicUser(u: UserRow) {
    return {
      id: u.id,
      email: u.email,
      hasPassword: !!u.password_hash,
      providers: [u.google_sub && 'google', u.apple_sub && 'apple'].filter(Boolean),
    };
  }

  /** Every data request is authorised by an opaque bearer token (NFR-21, NFR-22). */
  function requireAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
    if (!m) return next(new HttpError(401, 'Not signed in'));
    const tokenHash = sha256(m[1]);
    const s = db.prepare('SELECT user_id, created_at, last_seen_at FROM sessions WHERE token_hash = ?').get(tokenHash) as
      | { user_id: string; created_at: number; last_seen_at: number }
      | undefined;
    const t = now();
    if (!s || t - Number(s.last_seen_at) > config.sessionIdleMs || t - Number(s.created_at) > config.sessionMaxMs) {
      if (s) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      return next(new HttpError(401, 'Session expired'));
    }
    if (t - Number(s.last_seen_at) > 60_000) db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').run(t, tokenHash);
    req.userId = s.user_id;
    req.tokenHash = tokenHash;
    next();
  }

  const limit = (limiter: RateLimiter, keyFn: (req: Request) => string) => (req: Request, _res: Response, next: NextFunction) =>
    limiter.take(keyFn(req), now()) ? next() : next(new HttpError(429, 'Too many attempts, try again later'));

  const ipKey = (req: Request) => req.ip ?? 'unknown';
  const wrap =
    (fn: (req: AuthedRequest, res: Response) => Promise<unknown> | unknown) =>
    (req: Request, res: Response, next: NextFunction) =>
      Promise.resolve(fn(req as AuthedRequest, res)).catch(next);

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/auth/providers', (_req, res) => {
    const social = config.oauthMode === 'off' ? false : config.oauthMode;
    res.json({
      email: true,
      google: social === 'real' ? config.googleClientIds.length > 0 && 'real' : social,
      apple: social === 'real' ? config.appleClientIds.length > 0 && 'real' : social,
    });
  });

  app.post(
    '/auth/register',
    limit(authLimiter, ipKey),
    wrap(async (req, res) => {
      const email = normalizeEmail(String(req.body?.email ?? ''));
      if (!isValidEmail(email)) throw new HttpError(400, 'Enter a valid email address');
      const problem = passwordProblem(req.body?.password);
      if (problem) throw new HttpError(400, problem);
      if (findUserByEmail(email)) throw new HttpError(409, 'An account with this email already exists');
      const hash = await hashPassword(req.body.password);
      const id = randomUUID();
      db.prepare('INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)').run(id, email, hash, now());
      res.status(201).json({ token: createSession(id), user: publicUser(findUser(id)!) });
    }),
  );

  app.post(
    '/auth/login',
    limit(authLimiter, ipKey),
    wrap(async (req, res) => {
      const email = normalizeEmail(String(req.body?.email ?? ''));
      const password = String(req.body?.password ?? '');
      const user = findUserByEmail(email);
      const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
      if (!user || !ok) throw new HttpError(401, 'Incorrect email or password');
      res.json({ token: createSession(user.id), user: publicUser(user) });
    }),
  );

  app.post(
    '/auth/oauth',
    limit(authLimiter, ipKey),
    wrap(async (req, res) => {
      const provider = req.body?.provider as Provider;
      if (provider !== 'google' && provider !== 'apple') throw new HttpError(400, 'Unknown provider');
      let identity;
      try {
        identity = await verifyIdToken(config, provider, String(req.body?.idToken ?? ''));
      } catch (e) {
        throw new HttpError(401, (e as Error).message);
      }
      const col = provider === 'google' ? 'google_sub' : 'apple_sub';
      let user = db.prepare(`SELECT * FROM users WHERE ${col} = ?`).get(identity.subject) as UserRow | undefined;
      if (!user) {
        const byEmail = findUserByEmail(identity.email);
        if (byEmail) {
          // Link the verified provider identity to the existing account with the same email.
          db.prepare(`UPDATE users SET ${col} = ? WHERE id = ?`).run(identity.subject, byEmail.id);
          user = findUser(byEmail.id)!;
        } else {
          const id = randomUUID();
          db.prepare(`INSERT INTO users (id, email, ${col}, created_at) VALUES (?, ?, ?, ?)`).run(id, identity.email, identity.subject, now());
          user = findUser(id)!;
        }
      }
      res.json({ token: createSession(user.id), user: publicUser(user) });
    }),
  );

  app.post(
    '/auth/logout',
    requireAuth,
    wrap((req, res) => {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash!);
      res.json({ ok: true });
    }),
  );

  // FR-32: forgotten password. Always responds the same way so accounts cannot be enumerated.
  app.post(
    '/auth/forgot',
    limit(resetLimiter, (req) => `forgot:${ipKey(req)}`),
    wrap(async (req, res) => {
      const email = normalizeEmail(String(req.body?.email ?? ''));
      const user = isValidEmail(email) ? findUserByEmail(email) : undefined;
      if (user) {
        const code = randomCode();
        db.prepare(
          `INSERT INTO password_resets (user_id, code_hash, expires_at, attempts) VALUES (?, ?, ?, 0)
           ON CONFLICT(user_id) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0`,
        ).run(user.id, sha256(code), now() + RESET_TTL_MS);
        await mailer.send({
          to: user.email,
          subject: 'Reset your GymLog password',
          text: `Your password reset code is: ${code}\n\nEnter it in the app within 30 minutes. If you did not ask for this, ignore this email.`,
        });
      }
      res.json({ ok: true });
    }),
  );

  app.post(
    '/auth/reset',
    limit(authLimiter, ipKey),
    wrap(async (req, res) => {
      const email = normalizeEmail(String(req.body?.email ?? ''));
      const code = String(req.body?.code ?? '').trim().toUpperCase();
      const problem = passwordProblem(req.body?.password);
      if (problem) throw new HttpError(400, problem);
      const user = findUserByEmail(email);
      const reset = user
        ? (db.prepare('SELECT * FROM password_resets WHERE user_id = ?').get(user.id) as
            | { code_hash: string; expires_at: number; attempts: number }
            | undefined)
        : undefined;
      const invalid = new HttpError(400, 'Invalid or expired reset code');
      if (!user || !reset || Number(reset.expires_at) < now() || Number(reset.attempts) >= RESET_MAX_ATTEMPTS) throw invalid;
      if (sha256(code) !== reset.code_hash) {
        db.prepare('UPDATE password_resets SET attempts = attempts + 1 WHERE user_id = ?').run(user.id);
        throw invalid;
      }
      const hash = await hashPassword(req.body.password);
      tx(db, () => {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id);
        db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(user.id);
        // NFR-22: revoke every session on password change.
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
      });
      res.json({ token: createSession(user.id), user: publicUser(findUser(user.id)!) });
    }),
  );

  app.post(
    '/auth/change-password',
    requireAuth,
    limit(authLimiter, ipKey),
    wrap(async (req, res) => {
      const user = findUser(req.userId!)!;
      if (user.password_hash && !(await verifyPassword(String(req.body?.currentPassword ?? ''), user.password_hash)))
        throw new HttpError(401, 'Current password is incorrect');
      const problem = passwordProblem(req.body?.newPassword);
      if (problem) throw new HttpError(400, problem);
      const hash = await hashPassword(req.body.newPassword);
      tx(db, () => {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id);
        db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(user.id, req.tokenHash!);
      });
      res.json({ ok: true });
    }),
  );

  app.get(
    '/me',
    requireAuth,
    wrap((req, res) => {
      res.json({ user: publicUser(findUser(req.userId!)!) });
    }),
  );

  app.post(
    '/sync',
    requireAuth,
    wrap((req, res) => {
      const cursor = Number(req.body?.cursor ?? 0);
      if (!Number.isInteger(cursor) || cursor < 0) throw new HttpError(400, 'invalid cursor');
      const parsed = validateChanges(req.body?.changes ?? []);
      if ('error' in parsed) throw new HttpError(400, parsed.error);
      res.json(store.sync(req.userId!, cursor, parsed.changes));
    }),
  );

  // GDPR right of access / portability (NFR-24).
  app.get(
    '/account/export',
    requireAuth,
    wrap((req, res) => {
      const user = findUser(req.userId!)!;
      res.setHeader('Content-Disposition', 'attachment; filename="gymlog-account-export.json"');
      res.json({
        exportedAt: new Date(now()).toISOString(),
        account: { email: user.email, createdAt: new Date(Number(user.created_at)).toISOString() },
        records: store.all(user.id).filter((r) => !r.deleted),
      });
    }),
  );

  // FR-35 / TR-9: delete the account and all associated data (cascades to records and sessions).
  app.delete(
    '/account',
    requireAuth,
    wrap(async (req, res) => {
      const user = findUser(req.userId!)!;
      if (user.password_hash && !(await verifyPassword(String(req.body?.password ?? ''), user.password_hash)))
        throw new HttpError(401, 'Password is incorrect');
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
      res.json({ ok: true });
    }),
  );

  app.use((_req, _res, next) => next(new HttpError(404, 'Not found')));

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return void res.status(err.status).json({ error: err.message });
    if ((err as { type?: string }).type === 'entity.parse.failed') return void res.status(400).json({ error: 'Invalid JSON' });
    if ((err as { type?: string }).type === 'entity.too.large') return void res.status(413).json({ error: 'Request too large' });
    log({ level: 'error', path: req.path, error: (err as Error).message, stack: (err as Error).stack });
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

function defaultLog(entry: Record<string, unknown>) {
  console.log(JSON.stringify({ time: new Date().toISOString(), ...entry }));
}
