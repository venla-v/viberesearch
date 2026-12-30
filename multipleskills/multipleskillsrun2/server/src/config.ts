import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export interface Config {
  port: number;
  databasePath: string;
  encryptionKey: Buffer;
  corsOrigins: string[];
  sessionIdleMs: number;
  sessionMaxMs: number;
  mockOAuth: boolean;
  mailer: 'console';
  appUrl: string;
  production: boolean;
  /** Auth requests allowed per IP per minute. */
  authRateLimit: number;
}

function loadKey(dbPath: string, production: boolean): Buffer {
  const raw = process.env.DATA_ENCRYPTION_KEY?.trim();
  if (raw) {
    const key = Buffer.from(raw, 'base64');
    if (key.length !== 32) throw new Error('DATA_ENCRYPTION_KEY must be 32 bytes, base64-encoded');
    return key;
  }
  if (production) throw new Error('DATA_ENCRYPTION_KEY is required in production');
  if (dbPath === ':memory:') return randomBytes(32);
  // Development convenience: generate a key once and keep it next to the database (git-ignored).
  const keyFile = resolve(dirname(dbPath), 'dev-encryption.key');
  if (!existsSync(keyFile)) {
    mkdirSync(dirname(keyFile), { recursive: true });
    writeFileSync(keyFile, randomBytes(32).toString('base64'), { mode: 0o600 });
    console.warn(`[config] No DATA_ENCRYPTION_KEY set; generated a development key at ${keyFile}`);
  }
  return Buffer.from(readFileSync(keyFile, 'utf8').trim(), 'base64');
}

export function loadConfig(env = process.env): Config {
  const production = env.NODE_ENV === 'production';
  const databasePath = env.DATABASE_PATH || './data/gymlog.db';
  // Mock platform sign-in defaults to on in development and must stay off in production.
  const mockOAuth = env.AUTH_MOCK_OAUTH ? env.AUTH_MOCK_OAUTH === 'true' : !production;
  if (production && mockOAuth) throw new Error('AUTH_MOCK_OAUTH must not be enabled in production');
  return {
    port: Number(env.PORT || 4000),
    databasePath,
    encryptionKey: loadKey(databasePath, production),
    corsOrigins: (env.CORS_ORIGINS || 'http://localhost:8081,http://localhost:8082')
      .split(',').map((s) => s.trim()).filter(Boolean),
    sessionIdleMs: Number(env.SESSION_IDLE_DAYS || 30) * 86_400_000,
    sessionMaxMs: 180 * 86_400_000,
    mockOAuth,
    mailer: 'console',
    appUrl: env.APP_URL || 'http://localhost:8081',
    production,
    authRateLimit: Number(env.AUTH_RATE_LIMIT || 20),
  };
}
