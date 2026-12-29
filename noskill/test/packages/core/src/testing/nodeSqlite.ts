import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type { SqlDb, SqlValue } from '../db/adapter';
import { LocalStore } from '../db/store';

/** node:sqlite implementation of SqlDb, used by tests and the end-to-end sync test. */
export function nodeSqliteDb(path = ':memory:'): SqlDb {
  const db = new DatabaseSync(path);
  let depth = 0;
  const self: SqlDb = {
    async exec(sql) {
      db.exec(sql);
    },
    async run(sql, params: SqlValue[] = []) {
      db.prepare(sql).run(...params);
    },
    async all<T>(sql: string, params: SqlValue[] = []) {
      return db.prepare(sql).all(...params) as T[];
    },
    async get<T>(sql: string, params: SqlValue[] = []) {
      return (db.prepare(sql).get(...params) as T | undefined) ?? null;
    },
    async transaction(fn) {
      if (depth > 0) return fn();
      depth++;
      db.exec('BEGIN');
      try {
        const r = await fn();
        db.exec('COMMIT');
        return r;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      } finally {
        depth--;
      }
    },
  };
  return self;
}

export async function createTestStore(opts: { now?: () => number; path?: string } = {}): Promise<LocalStore> {
  const store = new LocalStore(nodeSqliteDb(opts.path), { newId: randomUUID, now: opts.now });
  await store.init();
  return store;
}
