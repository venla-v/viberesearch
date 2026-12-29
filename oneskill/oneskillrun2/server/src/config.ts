import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, resolve } from 'node:path';

export interface Config {
  port: number;
  production: boolean;
  databasePath: string;
  encryptionKey: Buffer;
  corsOrigins: string[];
  sessionIdleMs: number;
  sessionMaxMs: number;
  mailMode: 'console' | 'memory';
  oauthMode: 'mock' | 'real' | 'off';
  googleClientIds: string[];
  appleClientIds: string[];
  tlsCertFile?: string;
  tlsKeyFile?: string;
  backupDir: string;
  /** Max auth attempts per IP per 15 minutes. */
  authRateLimit: number;
}

const DAY = 24 * 60 * 60 * 1000;

function list(v: string | undefined): string[] {
  return (v ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Loads (or in development creates) the at-rest encryption key. Never commit the key. */
function loadKey(env: NodeJS.ProcessEnv, production: boolean, databasePath: string): Buffer {
  if (env.DATA_ENCRYPTION_KEY) {
    const key = Buffer.from(env.DATA_ENCRYPTION_KEY, 'base64');
    if (key.length !== 32) throw new Error('DATA_ENCRYPTION_KEY must be 32 bytes, base64-encoded');
    return key;
  }
  if (production) throw new Error('DATA_ENCRYPTION_KEY is required in production');
  if (databasePath === ':memory:') return randomBytes(32);
  const keyFile = resolve(dirname(databasePath), '.dev-encryption-key');
  if (existsSync(keyFile)) return Buffer.from(readFileSync(keyFile, 'utf8').trim(), 'base64');
  mkdirSync(dirname(keyFile), { recursive: true });
  const key = randomBytes(32);
  writeFileSync(keyFile, key.toString('base64'), { mode: 0o600 });
  console.warn(`[config] DATA_ENCRYPTION_KEY not set; generated a development key at ${keyFile}`);
  return key;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, overrides: Partial<Config> = {}): Config {
  const production = env.NODE_ENV === 'production';
  const databasePath = overrides.databasePath ?? env.DATABASE_PATH ?? './data/gymlog.db';
  const oauthMode = (env.OAUTH_MODE ?? (production ? 'real' : 'mock')) as Config['oauthMode'];
  if (production && oauthMode === 'mock') throw new Error('OAUTH_MODE=mock is not allowed in production');
  const cfg: Config = {
    port: Number(env.PORT ?? 4000),
    production,
    databasePath,
    encryptionKey: overrides.encryptionKey ?? loadKey(env, production, databasePath),
    corsOrigins: list(env.CORS_ORIGINS ?? 'http://localhost:8081,http://localhost:19006'),
    sessionIdleMs: Number(env.SESSION_IDLE_DAYS ?? 30) * DAY,
    sessionMaxMs: 180 * DAY,
    mailMode: (env.MAIL_MODE ?? 'console') as Config['mailMode'],
    oauthMode,
    googleClientIds: list(env.GOOGLE_CLIENT_IDS),
    appleClientIds: list(env.APPLE_CLIENT_IDS),
    tlsCertFile: env.TLS_CERT_FILE || undefined,
    tlsKeyFile: env.TLS_KEY_FILE || undefined,
    backupDir: env.BACKUP_DIR ?? './backups',
    authRateLimit: Number(env.AUTH_RATE_LIMIT ?? 50),
  };
  return { ...cfg, ...overrides };
}
