import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { Config } from './config';

export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface Database extends Queryable {
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** Postgres (production) via node-postgres. */
export function postgresDatabase(url: string, ssl: boolean): Database {
  const pool = new pg.Pool({ connectionString: url, ssl: ssl ? { rejectUnauthorized: true } : undefined, max: 10 });
  return {
    async query(sql, params) {
      return (await pool.query(sql, params as unknown[])).rows;
    },
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn({ query: async (sql, params) => (await client.query(sql, params as unknown[])).rows });
        await client.query('COMMIT');
        return result;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

/** Embedded Postgres (PGlite) for local development and tests, no Docker needed. */
export async function pgliteDatabase(dir?: string): Promise<Database> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dir) mkdirSync(dir, { recursive: true });
  const db = dir ? new PGlite(dir) : new PGlite();
  await db.waitReady;
  // PGlite is single-connection: serialise transactions so they don't interleave.
  let tail: Promise<unknown> = Promise.resolve();
  const q = async <T>(sql: string, params?: unknown[]) => (await db.query<T>(sql, params as unknown[])).rows;
  return {
    query: q,
    tx(fn) {
      const run = tail.then(() => db.transaction((t) => fn({ query: async (sql, params) => (await t.query<never>(sql, params as unknown[])).rows })));
      tail = run.catch(() => undefined);
      return run;
    },
    close: () => db.close(),
  };
}

export async function openDatabase(config: Config): Promise<Database> {
  const db = config.DATABASE_URL
    ? postgresDatabase(config.DATABASE_URL, config.DATABASE_SSL)
    : await pgliteDatabase(config.PGLITE_DIR || undefined);
  await migrate(db);
  return db;
}

function migrationsDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  // src/../migrations in dev, dist/migrations when bundled
  for (const candidate of [join(here, '..', 'migrations'), join(here, 'migrations')]) {
    try {
      readdirSync(candidate);
      return candidate;
    } catch {
      /* try next */
    }
  }
  throw new Error('migrations directory not found');
}

export async function migrate(db: Database): Promise<void> {
  await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const dir = migrationsDir();
  const applied = new Set((await db.query<{ name: string }>('SELECT name FROM schema_migrations')).map((r) => r.name));
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (applied.has(file)) continue;
    const sql = readFileSync(join(dir, file), 'utf8');
    await db.tx(async (q) => {
      for (const stmt of sql.split(/;\s*$/m).map((s) => s.trim()).filter(Boolean)) await q.query(stmt);
      await q.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    });
  }
}
