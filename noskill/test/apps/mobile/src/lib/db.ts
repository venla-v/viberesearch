import * as SQLite from 'expo-sqlite';
import type { SqlDb } from '@gym/core';

/** expo-sqlite implementation of the shared SqlDb interface. */
export async function openAppDatabase(name = 'gymlog.db'): Promise<SqlDb> {
  const db = await SQLite.openDatabaseAsync(name);
  // WAL keeps writes fast and durable if the app is killed mid-workout (NFR-13).
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  let depth = 0;
  return {
    exec: (sql) => db.execAsync(sql),
    run: async (sql, params = []) => {
      await db.runAsync(sql, params);
    },
    all: (sql, params = []) => db.getAllAsync(sql, params),
    get: (sql, params = []) => db.getFirstAsync(sql, params),
    async transaction(fn) {
      // The store serialises writes with a mutex, so nested calls only happen inside one task.
      if (depth > 0) return fn();
      depth++;
      let result!: Awaited<ReturnType<typeof fn>>;
      try {
        await db.withTransactionAsync(async () => {
          result = await fn();
        });
      } finally {
        depth--;
      }
      return result;
    },
  };
}
