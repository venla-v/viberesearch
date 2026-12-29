import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface Config {
  port: number;
  databasePath: string;
  encryptionKey: Buffer;
  sessionIdleDays: number;
  sessionMaxDays: number;
  corsOrigins: string[];
  production: boolean;
  /** 'console' prints emails to the server log (local stand-in). */
  emailMode: 'console';
}

function loadKey(production: boolean, dataDir: string): Buffer {
  const raw = process.env.DATA_ENCRYPTION_KEY;
  if (raw) {
    const key = Buffer.from(raw, 'base64');
    if (key.length !== 32) throw new Error('DATA_ENCRYPTION_KEY must be 32 bytes, base64-encoded');
    return key;
  }
  if (production) throw new Error('DATA_ENCRYPTION_KEY is required in production');
  // Development convenience: create a local key file once (gitignored).
  const file = path.join(dataDir, 'dev-encryption.key');
  if (!fs.existsSync(file)) {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(file, crypto.randomBytes(32).toString('base64'), { mode: 0o600 });
    console.warn(`[config] DATA_ENCRYPTION_KEY not set; generated a development key in ${file}`);
  }
  return Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'base64');
}

export function loadConfig(): Config {
  const production = process.env.NODE_ENV === 'production';
  const databasePath = process.env.DATABASE_PATH ?? path.resolve('data', 'liftlog.db');
  return {
    port: Number(process.env.PORT ?? 4000),
    databasePath,
    encryptionKey: loadKey(production, path.dirname(databasePath)),
    sessionIdleDays: Number(process.env.SESSION_IDLE_DAYS ?? 30),
    sessionMaxDays: Number(process.env.SESSION_MAX_DAYS ?? 180),
    corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:8081,http://localhost:19006')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    production,
    emailMode: 'console',
  };
}
