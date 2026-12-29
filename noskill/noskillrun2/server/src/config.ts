import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface Config {
  port: number;
  env: 'development' | 'test' | 'production';
  databasePath: string;
  encryptionKey: Buffer;
  corsOrigins: string[];
  appUrl: string;
  sessionIdleMs: number;
  sessionMaxMs: number;
  mockProviders: boolean;
  trustProxy: boolean;
}

function loadKey(env: Config['env'], databasePath: string): Buffer {
  const raw = process.env.DATA_ENCRYPTION_KEY?.trim();
  if (raw) {
    const key = Buffer.from(raw, 'base64');
    if (key.length !== 32) throw new Error('DATA_ENCRYPTION_KEY must be 32 bytes, base64-encoded');
    return key;
  }
  if (env === 'production') throw new Error('DATA_ENCRYPTION_KEY is required in production');
  if (databasePath === ':memory:') return crypto.randomBytes(32);
  // Development convenience: generate and keep a local key next to the database (gitignored).
  const keyFile = path.join(path.dirname(databasePath), 'dev-encryption.key');
  if (fs.existsSync(keyFile)) return Buffer.from(fs.readFileSync(keyFile, 'utf8').trim(), 'base64');
  fs.mkdirSync(path.dirname(keyFile), { recursive: true });
  const key = crypto.randomBytes(32);
  fs.writeFileSync(keyFile, key.toString('base64'), { mode: 0o600 });
  console.warn(`[config] DATA_ENCRYPTION_KEY not set; generated a development key at ${keyFile}`);
  return key;
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const env = (process.env.NODE_ENV as Config['env']) || 'development';
  const databasePath = overrides.databasePath ?? process.env.DATABASE_PATH ?? './data/workout.db';
  const idleDays = Number(process.env.SESSION_IDLE_DAYS || 30);
  const base: Config = {
    port: Number(process.env.PORT || 4000),
    env,
    databasePath,
    encryptionKey: overrides.encryptionKey ?? loadKey(env, databasePath),
    corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:8081,http://localhost:19006')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    appUrl: process.env.APP_URL || 'http://localhost:8081',
    sessionIdleMs: idleDays * 24 * 3600 * 1000,
    sessionMaxMs: 180 * 24 * 3600 * 1000,
    mockProviders: env !== 'production' && (process.env.AUTH_MOCK_PROVIDERS ?? 'true') === 'true',
    trustProxy: process.env.TRUST_PROXY === 'true',
  };
  return { ...base, ...overrides };
}
