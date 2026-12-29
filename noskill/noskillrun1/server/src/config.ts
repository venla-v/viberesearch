import path from 'node:path';

export interface Config {
  port: number;
  dbPath: string;
  dataDir: string;
  /** Base64 32-byte key for AES-256-GCM encryption at rest. */
  encryptionKey?: string;
  corsOrigins: string[];
  /** Public URL of the app, used in password reset emails. */
  appUrl: string;
  sessionIdleDays: number;
  sessionMaxDays: number;
  resetTokenMinutes: number;
  /** Enables the development stand-in for Apple/Google sign-in. Never enable in production. */
  mockOAuth: boolean;
  /** 'console' prints emails to the server log (development stand-in). */
  mailer: 'console';
  authRateLimit: number;
  tlsCertFile?: string;
  tlsKeyFile?: string;
  logRequests: boolean;
}

function bool(v: string | undefined, def: boolean): boolean {
  if (v == null || v === '') return def;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataDir = path.resolve(env.DATA_DIR ?? path.join(import.meta.dirname, '..', 'data'));
  const isProd = env.NODE_ENV === 'production';
  return {
    port: Number(env.PORT ?? 4000),
    dataDir,
    dbPath: env.DB_PATH ? path.resolve(env.DB_PATH) : path.join(dataDir, 'liftlog.sqlite'),
    encryptionKey: env.DATA_ENCRYPTION_KEY || undefined,
    corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:8081,http://localhost:19006')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    appUrl: env.APP_URL ?? 'http://localhost:8081',
    sessionIdleDays: Number(env.SESSION_IDLE_DAYS ?? 30),
    sessionMaxDays: Number(env.SESSION_MAX_DAYS ?? 180),
    resetTokenMinutes: Number(env.RESET_TOKEN_MINUTES ?? 60),
    mockOAuth: bool(env.AUTH_MOCK_OAUTH, !isProd),
    mailer: 'console',
    authRateLimit: Number(env.AUTH_RATE_LIMIT ?? 30),
    tlsCertFile: env.TLS_CERT_FILE || undefined,
    tlsKeyFile: env.TLS_KEY_FILE || undefined,
    logRequests: bool(env.LOG_REQUESTS, true),
  };
}
