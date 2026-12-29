export type SqlValue = string | number | null;

/** Minimal async SQLite interface implemented by expo-sqlite (app) and node:sqlite (tests). */
export interface SqlDb {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlValue[]): Promise<void>;
  all<T = Record<string, unknown>>(sql: string, params?: SqlValue[]): Promise<T[]>;
  get<T = Record<string, unknown>>(sql: string, params?: SqlValue[]): Promise<T | null>;
  /** Runs fn in a transaction; rolls back if it throws. */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}

/** Serialises async tasks so writes never interleave inside a transaction. */
export class Mutex {
  private tail: Promise<unknown> = Promise.resolve();
  run<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.tail.then(fn, fn);
    this.tail = result.catch(() => undefined);
    return result;
  }
}
