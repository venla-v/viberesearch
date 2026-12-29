import { z } from 'zod';

const list = z
  .string()
  .default('')
  .transform((s) => s.split(',').map((x) => x.trim()).filter(Boolean));
const bool = z
  .string()
  .default('false')
  .transform((s) => s === 'true' || s === '1');

const schema = z.object({
  APP_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().default(3000),
  /** Postgres connection string. If empty, an embedded PGlite database is used (dev/test only). */
  DATABASE_URL: z.string().default(''),
  DATABASE_SSL: bool,
  /** Directory for the embedded dev database; set to empty for an in-memory database. */
  PGLITE_DIR: z.string().default('./data/pglite'),
  JWT_SECRET: z.string().default(''),
  /** base64-encoded 32-byte key for encrypting synced data at rest. */
  DATA_ENCRYPTION_KEY: z.string().default(''),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  SESSION_IDLE_DAYS: z.coerce.number().positive().default(30),
  SESSION_MAX_DAYS: z.coerce.number().positive().default(180),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().positive().default(30),
  SMTP_URL: z.string().default(''),
  MAIL_FROM: z.string().default('Gym Log <no-reply@example.com>'),
  APPLE_CLIENT_IDS: list,
  GOOGLE_CLIENT_IDS: list,
  TRUST_PROXY: bool,
  /** Reject requests that didn't arrive over HTTPS (checked via X-Forwarded-Proto behind a proxy). */
  REQUIRE_HTTPS: bool,
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(600),
  LOG_LEVEL: z.string().default('info'),
});

export type Config = z.infer<typeof schema>;

const DEV_JWT_SECRET = 'dev-only-jwt-secret-change-me-0123456789';
const DEV_DATA_KEY = Buffer.alloc(32, 7).toString('base64');

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const c = schema.parse(env);
  if (c.APP_ENV === 'production') {
    const problems: string[] = [];
    if (!c.DATABASE_URL) problems.push('DATABASE_URL is required');
    if (c.JWT_SECRET.length < 32) problems.push('JWT_SECRET must be at least 32 characters');
    if (Buffer.from(c.DATA_ENCRYPTION_KEY, 'base64').length !== 32) problems.push('DATA_ENCRYPTION_KEY must be 32 bytes, base64');
    if (!c.SMTP_URL) problems.push('SMTP_URL is required for password reset emails');
    if (problems.length) throw new Error('Invalid production config: ' + problems.join('; '));
  }
  return {
    ...c,
    JWT_SECRET: c.JWT_SECRET || DEV_JWT_SECRET,
    DATA_ENCRYPTION_KEY: c.DATA_ENCRYPTION_KEY || DEV_DATA_KEY,
  };
}
