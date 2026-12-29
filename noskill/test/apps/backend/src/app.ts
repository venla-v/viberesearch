import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { registerAccountRoutes } from './account';
import { createAuth, HttpError, registerAuthRoutes } from './auth';
import type { Config } from './config';
import type { Context } from './context';
import { DataCipher } from './crypto';
import type { Database } from './db';
import { createMailer, type Mailer } from './mail';
import { remoteJwks } from './oauth';
import { registerSyncRoutes } from './sync';

export interface AppDeps {
  config: Config;
  db: Database;
  mailer?: Mailer;
  jwks?: Context['jwks'];
  logger?: boolean;
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const { config } = deps;
  const app = Fastify({
    trustProxy: config.TRUST_PROXY,
    bodyLimit: 1024 * 1024,
    logger:
      deps.logger === false
        ? false
        : {
            level: config.LOG_LEVEL,
            // Never log credentials, tokens or training data (NFR-26).
            redact: ['req.headers.authorization', 'req.body', 'res.body'],
          },
  });

  const ctx: Context = {
    config,
    db: deps.db,
    cipher: new DataCipher(config.DATA_ENCRYPTION_KEY),
    mailer: deps.mailer ?? createMailer(config, app.log),
    jwks: deps.jwks ?? remoteJwks(),
  };

  await app.register(helmet, { hsts: { maxAge: 31536000, includeSubDomains: true } });
  await app.register(rateLimit, { max: config.RATE_LIMIT_MAX, timeWindow: '1 minute' });

  if (config.REQUIRE_HTTPS) {
    // NFR-17: TLS is terminated by the load balancer; refuse anything that arrived over plain HTTP.
    app.addHook('onRequest', async (req, reply) => {
      if (req.url !== '/health' && req.protocol !== 'https') {
        reply.code(403).send({ error: 'https_required' });
      }
    });
  }

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) return reply.code(err.status).send({ error: err.code });
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: 'invalid_request', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: (err as { code?: string }).code ?? 'bad_request' });
    req.log.error({ err }, 'unhandled error'); // NFR-35: structured error log for monitoring/alerts
    return reply.code(500).send({ error: 'internal_error' });
  });

  app.get('/health', async () => {
    await ctx.db.query('SELECT 1');
    return { ok: true };
  });

  const auth = createAuth(ctx);
  registerAuthRoutes(app, ctx, auth);
  registerSyncRoutes(app, ctx, auth);
  registerAccountRoutes(app, ctx, auth);
  return app;
}
