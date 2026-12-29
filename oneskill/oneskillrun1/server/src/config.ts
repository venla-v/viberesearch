import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export interface Config {
  port: number;
  databasePath: string;
  /** 32-byte key for AES-256-GCM encryption of user data at rest (NFR-18). */
  encryptionKey: Buffer;
  corsOrigins: string[];
  /** Public URL of the app, used in password reset emails. */
  appUrl: string;
  sessionIdleDays: number;
  sessionMaxDays: number;
  /** Reject plain-HTTP requests (behind a TLS-terminating proxy) (NFR-17). */
  requireHttps: boolean;
  trustProxy: boolean;
  /** Development stand-in for Apple/Google sign-in. Never enable in production. */
  mockPlatformSignIn: boolean;
  mailer: 'console';
  production: boolean;
}

const DEV_KEY_FILE = resolve(import.meta.dirname, '..', '.data', 'dev-encryption.key');

function loadEncryptionKey(production: boolean, env: NodeJS.ProcessEnv): Buffer {
  const raw = env.DATA_ENCRYPTION_KEY;
  if (raw) {
    const key = Buffer.from(raw, 'base64');
    if (key.length !== 32) throw new Error('DATA_ENCRYPTION_KEY must be 32 bytes, base64-encoded');
    return key;
  }
  if (production) throw new Error('DATA_ENCRYPTION_KEY is required in production');
  // Development convenience: a random key kept in the git-ignored .data folder.
  if (existsSync(DEV_KEY_FILE)) return Buffer.from(readFileSync(DEV_KEY_FILE, 'utf8').trim(), 'base64');
  const key = randomBytes(32);
  mkdirSync(dirname(DEV_KEY_FILE), { recursive: true });
  writeFileSync(DEV_KEY_FILE, key.toString('base64'), { mode: 0o600 });
  return key;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, overrides: Partial<Config> = {}): Config {
  const production = env.NODE_ENV === 'production';
  const bool = (v: string | undefined, d: boolean) => (v == null || v === '' ? d : v === 'true' || v === '1');
  const cfg: Config = {
    port: Number(env.PORT ?? 4000),
    databasePath: env.DATABASE_PATH ?? resolve(import.meta.dirname, '..', '.data', 'workout.db'),
    encryptionKey: overrides.encryptionKey ?? loadEncryptionKey(production, env),
    corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:8081,http://127.0.0.1:8081')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    appUrl: env.APP_URL ?? 'http://localhost:8081',
    sessionIdleDays: Number(env.SESSION_IDLE_DAYS ?? 30),
    sessionMaxDays: Number(env.SESSION_MAX_DAYS ?? 180),
    requireHttps: bool(env.REQUIRE_HTTPS, production),
    trustProxy: bool(env.TRUST_PROXY, production),
    mockPlatformSignIn: bool(env.MOCK_PLATFORM_SIGN_IN, !production),
    mailer: 'console',
    production,
    ...overrides,
  };
  if (production && cfg.mockPlatformSignIn) throw new Error('MOCK_PLATFORM_SIGN_IN must not be enabled in production');
  return cfg;
}
