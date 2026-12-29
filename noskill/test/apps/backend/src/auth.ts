import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';
import type { Context } from './context';
import { hashPassword, randomDigits, randomToken, safeEqual, sha256, verifyPassword } from './crypto';
import type { Queryable } from './db';
import { verifyOAuthToken } from './oauth';

export interface AuthUser {
  userId: string;
  sessionId: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthUser;
  }
}

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(8).max(128);

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: { id: string; email: string | null };
}

export function createAuth(ctx: Context) {
  const secret = new TextEncoder().encode(ctx.config.JWT_SECRET);
  const idleMs = ctx.config.SESSION_IDLE_DAYS * 86400_000;
  const maxMs = ctx.config.SESSION_MAX_DAYS * 86400_000;

  async function accessToken(userId: string, sessionId: string): Promise<string> {
    return new SignJWT({ sid: sessionId })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuedAt()
      .setAudience('gym-log-app')
      .setIssuer('gym-log-api')
      .setExpirationTime(`${ctx.config.ACCESS_TOKEN_TTL_SECONDS}s`)
      .sign(secret);
  }

  async function issueSession(q: Queryable, userId: string, userAgent: string | undefined): Promise<Tokens> {
    const sessionId = randomUUID();
    const secretPart = randomToken();
    await q.query('INSERT INTO sessions (id, user_id, token_hash, user_agent) VALUES ($1, $2, $3, $4)', [
      sessionId,
      userId,
      sha256(secretPart),
      userAgent?.slice(0, 200) ?? null,
    ]);
    return tokensFor(q, userId, sessionId, secretPart);
  }

  async function tokensFor(q: Queryable, userId: string, sessionId: string, secretPart: string): Promise<Tokens> {
    const [user] = await q.query<{ email: string | null }>('SELECT email FROM users WHERE id = $1', [userId]);
    return {
      accessToken: await accessToken(userId, sessionId),
      refreshToken: `${sessionId}.${secretPart}`,
      expiresIn: ctx.config.ACCESS_TOKEN_TTL_SECONDS,
      user: { id: userId, email: user?.email ?? null },
    };
  }

  function sessionValid(s: { revoked_at: Date | null; last_used_at: Date | string; created_at: Date | string }): boolean {
    const now = Date.now();
    return !s.revoked_at && now - new Date(s.last_used_at).getTime() < idleMs && now - new Date(s.created_at).getTime() < maxMs;
  }

  /** Verifies the access token and that its session is still active (NFR-21, NFR-22). */
  async function authenticate(request: FastifyRequest): Promise<AuthUser> {
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new HttpError(401, 'unauthorized');
    let payload;
    try {
      ({ payload } = await jwtVerify(header.slice(7), secret, { audience: 'gym-log-app', issuer: 'gym-log-api', algorithms: ['HS256'] }));
    } catch {
      throw new HttpError(401, 'invalid_token');
    }
    const sid = typeof payload.sid === 'string' ? payload.sid : '';
    const [session] = await ctx.db.query<{ user_id: string; revoked_at: Date | null; last_used_at: Date; created_at: Date }>(
      'SELECT user_id, revoked_at, last_used_at, created_at FROM sessions WHERE id = $1',
      [sid],
    );
    if (!session || session.user_id !== payload.sub || !sessionValid(session)) throw new HttpError(401, 'session_expired');
    return { userId: session.user_id, sessionId: sid };
  }

  async function revokeAllSessions(q: Queryable, userId: string, exceptSessionId?: string): Promise<void> {
    await q.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL AND id != $2', [
      userId,
      exceptSessionId ?? '00000000-0000-0000-0000-000000000000',
    ]);
  }

  return { issueSession, authenticate, revokeAllSessions, sessionValid, tokensFor };
}

export type Auth = ReturnType<typeof createAuth>;

export function registerAuthRoutes(app: FastifyInstance, ctx: Context, auth: Auth): void {
  const authLimit = { rateLimit: { max: 20, timeWindow: '1 minute' } };
  const ua = (r: FastifyRequest) => r.headers['user-agent'];

  app.post('/v1/auth/register', { config: authLimit }, async (req, reply) => {
    const body = z.object({ email, password, consent: z.boolean() }).parse(req.body);
    if (!body.consent) throw new HttpError(400, 'consent_required');
    const passwordHash = await hashPassword(body.password);
    const tokens = await ctx.db.tx(async (q) => {
      const existing = await q.query('SELECT 1 FROM users WHERE email = $1', [body.email]);
      if (existing.length) throw new HttpError(409, 'email_taken');
      const id = randomUUID();
      await q.query('INSERT INTO users (id, email, password_hash, consent_at) VALUES ($1, $2, $3, now())', [
        id,
        body.email,
        passwordHash,
      ]);
      return auth.issueSession(q, id, ua(req));
    });
    reply.code(201);
    return tokens;
  });

  app.post('/v1/auth/login', { config: authLimit }, async (req) => {
    const body = z.object({ email, password: z.string().max(128) }).parse(req.body);
    const [user] = await ctx.db.query<{ id: string; password_hash: string | null }>(
      'SELECT id, password_hash FROM users WHERE email = $1',
      [body.email],
    );
    const ok = await verifyPassword(body.password, user?.password_hash ?? null);
    if (!user || !ok) throw new HttpError(401, 'invalid_credentials');
    return auth.issueSession(ctx.db, user.id, ua(req));
  });

  app.post('/v1/auth/oauth', { config: authLimit }, async (req) => {
    const body = z
      .object({ provider: z.enum(['apple', 'google']), idToken: z.string().min(10).max(8000), nonce: z.string().max(200).optional(), consent: z.boolean().optional() })
      .parse(req.body);
    const identity = await verifyOAuthToken(ctx, body.provider, body.idToken, body.nonce);
    const col = body.provider === 'apple' ? 'apple_sub' : 'google_sub';
    return ctx.db.tx(async (q) => {
      let [user] = await q.query<{ id: string }>(`SELECT id FROM users WHERE ${col} = $1`, [identity.sub]);
      if (!user && identity.email && identity.emailVerified) {
        // Link to an existing account with the same verified email.
        [user] = await q.query<{ id: string }>(`UPDATE users SET ${col} = $1 WHERE email = $2 AND ${col} IS NULL RETURNING id`, [
          identity.sub,
          identity.email,
        ]);
      }
      if (!user) {
        if (!body.consent) throw new HttpError(409, 'consent_required');
        const id = randomUUID();
        const freeEmail = identity.email && identity.emailVerified && !(await q.query('SELECT 1 FROM users WHERE email = $1', [identity.email])).length;
        await q.query(`INSERT INTO users (id, email, ${col}, consent_at) VALUES ($1, $2, $3, now())`, [
          id,
          freeEmail ? identity.email : null,
          identity.sub,
        ]);
        user = { id };
      }
      return auth.issueSession(q, user.id, ua(req));
    });
  });

  app.post('/v1/auth/refresh', { config: authLimit }, async (req) => {
    const { refreshToken } = z.object({ refreshToken: z.string().min(10).max(300) }).parse(req.body);
    const [sessionId, secretPart] = refreshToken.split('.');
    if (!sessionId || !secretPart || !z.string().uuid().safeParse(sessionId).success) throw new HttpError(401, 'invalid_token');
    const result = await ctx.db.tx(async (q) => {
      const [s] = await q.query<{
        user_id: string;
        token_hash: string;
        prev_token_hash: string | null;
        revoked_at: Date | null;
        last_used_at: Date;
        created_at: Date;
      }>('SELECT * FROM sessions WHERE id = $1 FOR UPDATE', [sessionId]);
      if (!s || !auth.sessionValid(s)) throw new HttpError(401, 'session_expired');
      const presented = sha256(secretPart);
      if (!safeEqual(presented, s.token_hash)) {
        if (s.prev_token_hash && safeEqual(presented, s.prev_token_hash)) {
          // A rotated-out token was reused: assume it leaked and revoke the session.
          await q.query('UPDATE sessions SET revoked_at = now() WHERE id = $1', [sessionId]);
        }
        return null; // throw after commit so the revocation sticks
      }
      const next = randomToken();
      await q.query('UPDATE sessions SET prev_token_hash = token_hash, token_hash = $2, last_used_at = now() WHERE id = $1', [
        sessionId,
        sha256(next),
      ]);
      return auth.tokensFor(q, s.user_id, sessionId, next);
    });
    if (!result) throw new HttpError(401, 'invalid_token');
    return result;
  });

  app.post('/v1/auth/logout', async (req, reply) => {
    const a = await auth.authenticate(req);
    await ctx.db.query('UPDATE sessions SET revoked_at = now() WHERE id = $1', [a.sessionId]);
    reply.code(204);
  });

  app.post('/v1/auth/password/change', { config: authLimit }, async (req) => {
    const a = await auth.authenticate(req);
    const body = z.object({ currentPassword: z.string().max(128), newPassword: password }).parse(req.body);
    const [user] = await ctx.db.query<{ password_hash: string | null }>('SELECT password_hash FROM users WHERE id = $1', [a.userId]);
    if (!(await verifyPassword(body.currentPassword, user?.password_hash ?? null))) throw new HttpError(401, 'invalid_credentials');
    const hash = await hashPassword(body.newPassword);
    await ctx.db.tx(async (q) => {
      await q.query('UPDATE users SET password_hash = $2, password_changed_at = now() WHERE id = $1', [a.userId, hash]);
      await auth.revokeAllSessions(q, a.userId, a.sessionId); // NFR-22
    });
    return { ok: true };
  });

  // FR-32: a one-time code is emailed; the response never reveals whether the email exists.
  app.post('/v1/auth/password/forgot', { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } } }, async (req, reply) => {
    const body = z.object({ email }).parse(req.body);
    const [user] = await ctx.db.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [body.email]);
    if (user) {
      const code = randomDigits(8);
      await ctx.db.tx(async (q) => {
        await q.query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [user.id]);
        await q.query(
          `INSERT INTO password_resets (id, user_id, code_hash, expires_at) VALUES ($1, $2, $3, now() + ($4 || ' minutes')::interval)`,
          [randomUUID(), user.id, sha256(code), String(ctx.config.PASSWORD_RESET_TTL_MINUTES)],
        );
      });
      await ctx.mailer.send(
        body.email,
        'Your Gym Log password reset code',
        `Your password reset code is ${code}\n\nIt expires in ${ctx.config.PASSWORD_RESET_TTL_MINUTES} minutes. If you didn't ask for this, you can ignore this email.`,
      );
    }
    reply.code(202);
    return { ok: true };
  });

  app.post('/v1/auth/password/reset', { config: authLimit }, async (req) => {
    const body = z.object({ email, code: z.string().regex(/^\d{8}$/), newPassword: password }).parse(req.body);
    const hash = await hashPassword(body.newPassword);
    await ctx.db.tx(async (q) => {
      const [reset] = await q.query<{ id: string; user_id: string; code_hash: string; attempts: number }>(
        `SELECT r.id, r.user_id, r.code_hash, r.attempts FROM password_resets r JOIN users u ON u.id = r.user_id
         WHERE u.email = $1 AND r.used_at IS NULL AND r.expires_at > now() ORDER BY r.created_at DESC LIMIT 1 FOR UPDATE`,
        [body.email],
      );
      if (!reset || reset.attempts >= 5) throw new HttpError(400, 'invalid_code');
      if (!safeEqual(sha256(body.code), reset.code_hash)) {
        await q.query('UPDATE password_resets SET attempts = attempts + 1 WHERE id = $1', [reset.id]);
        return 'bad';
      }
      await q.query('UPDATE password_resets SET used_at = now() WHERE id = $1', [reset.id]);
      await q.query('UPDATE users SET password_hash = $2, password_changed_at = now() WHERE id = $1', [reset.user_id, hash]);
      await auth.revokeAllSessions(q, reset.user_id);
      return 'ok';
    }).then((r) => {
      if (r === 'bad') throw new HttpError(400, 'invalid_code');
    });
    return { ok: true };
  });
}

export async function requireAuth(auth: Auth, req: FastifyRequest, _reply?: FastifyReply): Promise<AuthUser> {
  const a = await auth.authenticate(req);
  req.auth = a;
  return a;
}
