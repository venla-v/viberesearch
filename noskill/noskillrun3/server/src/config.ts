import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, resolve } from 'node:path';

export interface Config {
  port: number;
  env: 'development' | 'test' | 'production';
  databasePath: string;
  encryptionKey: Buffer;
  corsOrigins: string[];
  appUrl: string;
  sessionIdleMs: number;
  sessionMaxMs: number;
  resetTokenMs: number;
  mailTransport: 'console' | 'memory';
  mockOAuth: boolean;
  rateLimit: { windowMs: number; max: number } | null;
}

function bool(v: string | undefined, fallback: boolean): boolean {
  if (v === undefined || v === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}

function num(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isFinite(n) ? n : fallback;
}

function loadKey(raw: string | undefined, env: Config['env'], databasePath: string): Buffer {
  if (raw) {
    const key = Buffer.from(raw, 'base64');
    if (key.length !== 32) throw new Error('DATA_ENCRYPTION_KEY must be 32 bytes, base64 encoded');
    return key;
  }
  if (env === 'production') throw new Error('DATA_ENCRYPTION_KEY is required in production');
  if (databasePath === ':memory:') return randomBytes(32);
  // Development convenience: generate a key next to the database (gitignored).
  const keyFile = resolve(dirname(databasePath), 'dev-encryption.key');
  if (existsSync(keyFile)) return Buffer.from(readFileSync(keyFile, 'utf8').trim(), 'base64');
  mkdirSync(dirname(keyFile), { recursive: true });
  const key = randomBytes(32);
  writeFileSync(keyFile, key.toString('base64'), { mode: 0o600 });
  return key;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, overrides: Partial<Config> = {}): Config {
  const mode = (
    env.NODE_ENV === 'production' || env.NODE_ENV === 'test' ? env.NODE_ENV : 'development'
  ) as Config['env'];
  const databasePath =
    overrides.databasePath ?? (env.DATABASE_PATH ? resolve(env.DATABASE_PATH) : resolve('data/workout.db'));
  const mockOAuth = overrides.mockOAuth ?? bool(env.MOCK_OAUTH, mode !== 'production');
  if (mode === 'production' && mockOAuth) throw new Error('MOCK_OAUTH must be disabled in production');
  const config: Config = {
    port: num(env.PORT, 4000),
    env: mode,
    databasePath,
    encryptionKey: overrides.encryptionKey ?? loadKey(env.DATA_ENCRYPTION_KEY, mode, databasePath),
    corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:8081,http://localhost:8082')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    appUrl: env.APP_URL ?? 'http://localhost:8081',
    sessionIdleMs: num(env.SESSION_IDLE_DAYS, 30) * 24 * 3600 * 1000,
    sessionMaxMs: 365 * 24 * 3600 * 1000,
    resetTokenMs: num(env.RESET_TOKEN_MINUTES, 60) * 60 * 1000,
    mailTransport: env.MAIL_TRANSPORT === 'memory' ? 'memory' : 'console',
    mockOAuth,
    rateLimit: mode === 'test' ? null : { windowMs: 15 * 60 * 1000, max: 30 },
  };
  return { ...config, ...overrides };
}
