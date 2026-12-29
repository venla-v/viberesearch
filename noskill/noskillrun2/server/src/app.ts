import crypto from 'node:crypto';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import type { Config } from './config.ts';
import type { DB } from './db.ts';
import { tx } from './db.ts';
import type { Mailer } from './mailer.ts';
import { rateLimit } from './ratelimit.ts';
import { hashPassword, randomToken, sha256, verifyPassword } from './security.ts';
import { exportUserRecords, sync, validateChanges, ValidationError } from './sync.ts';

interface AuthedRequest extends Request {
  userId?: string;
  tokenHash?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;
const RESET_TTL_MS = 60 * 60 * 1000;

export function createApp(db: DB, config: Config, mailer: Mailer) {
  const app = express();
  if (config.trustProxy) app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '5mb' }));

  // Request id + structured logging without personal data (NFR-35).
  app.use((req, res, next) => {
    const id = crypto.randomUUID();
    const start = Date.now();
    res.setHeader('X-Request-Id', id);
    res.on('finish', () => {
      if (config.env !== 'test') {
        console.log(JSON.stringify({ t: new Date().toISOString(), id, method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - start }));
      }
    });
    next();
  });

  // Security headers and CORS.
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    if (config.env === 'production') res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    const origin = req.headers.origin;
    if (origin && config.corsOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: config.env === 'test' ? 10_000 : 50 });

  function createSession(userId: string) {
    const token = randomToken();
    const now = Date.now();
    db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, last_used_at) VALUES (?, ?, ?, ?)').run(sha256(token), userId, now, now);
    return token;
  }

  function userInfo(userId: string) {
    const u = db.prepare('SELECT id, email, provider, created_at FROM users WHERE id = ?').get(userId) as
      | { id: string; email: string; provider: string; created_at: number }
      | undefined;
    return u ? { id: u.id, email: u.email, provider: u.provider, createdAt: u.created_at } : null;
  }

  // Every data endpoint goes through this (NFR-21, NFR-22).
  function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    const hash = sha256(token);
    const s = db.prepare('SELECT user_id, created_at, last_used_at FROM sessions WHERE token_hash = ?').get(hash) as
      | { user_id: string; created_at: number; last_used_at: number }
      | undefined;
    const now = Date.now();
    if (!s || now - s.last_used_at > config.sessionIdleMs || now - s.created_at > config.sessionMaxMs) {
      if (s) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash);
      res.status(401).json({ error: 'session_expired' });
      return;
    }
    db.prepare('UPDATE sessions SET last_used_at = ? WHERE token_hash = ?').run(now, hash);
    req.userId = s.user_id;
    req.tokenHash = hash;
    next();
  }

  const asyncH =
    (fn: (req: AuthedRequest, res: Response) => Promise<void> | void) => (req: Request, res: Response, next: NextFunction) =>
      Promise.resolve(fn(req as AuthedRequest, res)).catch(next);

  function readCredentials(body: unknown) {
    const b = (body ?? {}) as Record<string, unknown>;
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    const password = typeof b.password === 'string' ? b.password : '';
    return { email, password };
  }

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/auth/providers', (_req, res) => {
    res.json({ password: true, mock: config.mockProviders });
  });

  app.post(
    '/auth/register',
    authLimiter,
    asyncH(async (req, res) => {
      const { email, password } = readCredentials(req.body);
      if (!EMAIL_RE.test(email) || email.length > 254) {
        res.status(400).json({ error: 'invalid_email' });
        return;
      }
      if (password.length < MIN_PASSWORD || password.length > 200) {
        res.status(400).json({ error: 'weak_password' });
        return;
      }
      if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
        res.status(409).json({ error: 'email_taken' });
        return;
      }
      const id = crypto.randomUUID();
      const hash = await hashPassword(password);
      db.prepare('INSERT INTO users (id, email, password_hash, provider, created_at) VALUES (?, ?, ?, ?, ?)').run(id, email, hash, 'password', Date.now());
      res.status(201).json({ token: createSession(id), user: userInfo(id) });
    }),
  );

  app.post(
    '/auth/login',
    authLimiter,
    asyncH(async (req, res) => {
      const { email, password } = readCredentials(req.body);
      const u = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(email) as
        | { id: string; password_hash: string | null }
        | undefined;
      const ok = u?.password_hash ? await verifyPassword(password, u.password_hash) : false;
      if (!u || !ok) {
        res.status(401).json({ error: 'invalid_credentials' });
        return;
      }
      res.json({ token: createSession(u.id), user: userInfo(u.id) });
    }),
  );

  // Local stand-in for "Sign in with Apple / Google" (NFR-20). Disabled in production.
  app.post('/auth/oauth/mock', authLimiter, (req, res) => {
    if (!config.mockProviders) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const { email } = readCredentials(req.body);
    const provider = (req.body?.provider === 'apple' ? 'apple' : 'google') as string;
    if (!EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'invalid_email' });
      return;
    }
    let u = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
    if (!u) {
      u = { id: crypto.randomUUID() };
      db.prepare('INSERT INTO users (id, email, password_hash, provider, created_at) VALUES (?, ?, NULL, ?, ?)').run(u.id, email, provider, Date.now());
    }
    res.json({ token: createSession(u.id), user: userInfo(u.id) });
  });

  app.post(
    '/auth/forgot-password',
    authLimiter,
    asyncH(async (req, res) => {
      const { email } = readCredentials(req.body);
      const u = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
      if (u) {
        const token = randomToken();
        db.prepare('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(sha256(token), u.id, Date.now() + RESET_TTL_MS);
        const link = `${config.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
        await mailer.send({
          to: email,
          subject: 'Reset your password',
          text: `Someone asked to reset the password for your workout log account.\n\nOpen this link within 1 hour to choose a new password:\n${link}\n\nReset code: ${token}\n\nIf you did not ask for this, you can ignore this email.`,
        });
      }
      // Same answer whether or not the account exists (no account enumeration).
      res.json({ ok: true });
    }),
  );

  app.post(
    '/auth/reset-password',
    authLimiter,
    asyncH(async (req, res) => {
      const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (password.length < MIN_PASSWORD || password.length > 200) {
        res.status(400).json({ error: 'weak_password' });
        return;
      }
      const r = db.prepare('SELECT user_id, expires_at, used FROM password_resets WHERE token_hash = ?').get(sha256(token)) as
        | { user_id: string; expires_at: number; used: number }
        | undefined;
      if (!r || r.used || r.expires_at < Date.now()) {
        res.status(400).json({ error: 'invalid_token' });
        return;
      }
      const hash = await hashPassword(password);
      tx(db, () => {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, r.user_id);
        db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ?').run(r.user_id);
        // Revoke every session on password change (NFR-22).
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(r.user_id);
      });
      res.json({ ok: true });
    }),
  );

  app.post(
    '/auth/change-password',
    requireAuth,
    asyncH(async (req, res) => {
      const current = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const next = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      const u = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.userId!) as { password_hash: string | null };
      if (u.password_hash && !(await verifyPassword(current, u.password_hash))) {
        res.status(401).json({ error: 'invalid_credentials' });
        return;
      }
      if (next.length < MIN_PASSWORD || next.length > 200) {
        res.status(400).json({ error: 'weak_password' });
        return;
      }
      const hash = await hashPassword(next);
      tx(db, () => {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, req.userId!);
        db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(req.userId!, req.tokenHash!);
      });
      res.json({ ok: true });
    }),
  );

  app.post('/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash!);
    res.json({ ok: true });
  });

  app.post('/auth/logout-all', requireAuth, (req: AuthedRequest, res) => {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.userId!);
    res.json({ ok: true });
  });

  app.get('/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: userInfo(req.userId!) });
  });

  app.post('/sync', requireAuth, (req: AuthedRequest, res) => {
    try {
      const cursor = Number(req.body?.cursor ?? 0);
      const changes = validateChanges(req.body?.changes ?? []);
      res.json(sync(db, config.encryptionKey, req.userId!, Number.isFinite(cursor) ? cursor : 0, changes));
    } catch (e) {
      if (e instanceof ValidationError) {
        res.status(400).json({ error: 'invalid_request', message: e.message });
        return;
      }
      throw e;
    }
  });

  // GDPR access / portability (NFR-24).
  app.get('/account/export', requireAuth, (req: AuthedRequest, res) => {
    res.setHeader('Content-Disposition', 'attachment; filename="workout-account-export.json"');
    res.json({ exportedAt: new Date().toISOString(), user: userInfo(req.userId!), ...exportUserRecords(db, config.encryptionKey, req.userId!) });
  });

  // FR-35 / TR-9: delete account and all associated data.
  app.delete('/account', requireAuth, (req: AuthedRequest, res) => {
    tx(db, () => {
      for (const table of ['records', 'record_conflicts', 'sessions', 'password_resets']) {
        db.prepare(`DELETE FROM ${table} WHERE user_id = ?`).run(req.userId!);
      }
      db.prepare('DELETE FROM users WHERE id = ?').run(req.userId!);
    });
    res.json({ ok: true });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: 'not_found' });
  });

  app.use((err: Error & { type?: string; status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
      res.status(err.status ?? 400).json({ error: 'invalid_request' });
      return;
    }
    console.error(JSON.stringify({ t: new Date().toISOString(), level: 'error', message: err.message, stack: err.stack }));
    res.status(500).json({ error: 'internal_error' });
  });

  return app;
}
