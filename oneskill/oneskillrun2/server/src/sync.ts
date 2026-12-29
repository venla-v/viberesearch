import { randomUUID } from 'node:crypto';
import { type DB, tx } from './db.ts';
import { decrypt, encrypt } from './security.ts';

export const COLLECTIONS = ['exercises', 'templates', 'sessions', 'bodyweights', 'settings'] as const;
export type Collection = (typeof COLLECTIONS)[number];
/** Collections whose concurrent edits are kept side by side instead of last-write-wins. */
const FORK_ON_CONFLICT: ReadonlySet<Collection> = new Set(['sessions', 'templates']);

export interface Change {
  collection: Collection;
  id: string;
  baseRev?: number;
  updatedAt: number;
  deleted: boolean;
  data: Record<string, unknown>;
}

export interface StoredRecord {
  collection: Collection;
  id: string;
  rev: number;
  updatedAt: number;
  deleted: boolean;
  data: Record<string, unknown>;
}

export type Resolution =
  | { action: 'accept' }
  | { action: 'reject' }
  /** Keep the server version and store the client's version as a separate copy. */
  | { action: 'fork' };

/**
 * Conflict resolution (NFR-14). Deterministic rules:
 * 1. New record, or client edited the latest server revision → accept.
 * 2. Concurrent change (server moved on since the client's base revision):
 *    - edit vs delete: the edit wins (deleting never silently discards someone's edit);
 *    - both deleted: nothing to do;
 *    - workouts/templates edited on two devices: keep both, client's becomes a "conflict copy";
 *    - other records (bodyweight, settings, custom exercises): last write (updatedAt) wins.
 */
export function resolveChange(existing: StoredRecord | null, change: Change): Resolution {
  if (!existing) return { action: 'accept' };
  if (change.baseRev !== undefined && change.baseRev === existing.rev) return { action: 'accept' };
  if (change.deleted && existing.deleted) return { action: 'reject' };
  if (change.deleted && !existing.deleted) return { action: 'reject' };
  if (!change.deleted && existing.deleted) return { action: 'accept' };
  if (JSON.stringify(change.data) === JSON.stringify(existing.data)) return { action: 'reject' };
  if (FORK_ON_CONFLICT.has(change.collection)) return { action: 'fork' };
  return change.updatedAt > existing.updatedAt ? { action: 'accept' } : { action: 'reject' };
}

const MAX_ID = 128;
const MAX_CHANGES = 2000;
export const PULL_PAGE = 2000;

/** Validates untrusted input; returns an error message or null. */
export function validateChanges(input: unknown): { changes: Change[] } | { error: string } {
  if (!Array.isArray(input)) return { error: 'changes must be an array' };
  if (input.length > MAX_CHANGES) return { error: `at most ${MAX_CHANGES} changes per request` };
  const out: Change[] = [];
  for (const c of input) {
    if (!c || typeof c !== 'object') return { error: 'invalid change' };
    const { collection, id, baseRev, updatedAt, deleted, data } = c as Record<string, unknown>;
    if (!COLLECTIONS.includes(collection as Collection)) return { error: 'invalid collection' };
    if (typeof id !== 'string' || id.length === 0 || id.length > MAX_ID) return { error: 'invalid id' };
    if (baseRev !== undefined && baseRev !== null && !Number.isInteger(baseRev)) return { error: 'invalid baseRev' };
    if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt)) return { error: 'invalid updatedAt' };
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'invalid data' };
    out.push({
      collection: collection as Collection,
      id,
      baseRev: (baseRev ?? undefined) as number | undefined,
      updatedAt,
      deleted: deleted === true,
      data: { ...(data as Record<string, unknown>), id },
    });
  }
  return { changes: out };
}

export class SyncStore {
  private readonly db: DB;
  private readonly key: Buffer;
  constructor(db: DB, key: Buffer) {
    this.db = db;
    this.key = key;
  }

  private row2rec(row: Record<string, unknown>): StoredRecord {
    return {
      collection: row.collection as Collection,
      id: row.id as string,
      rev: Number(row.rev),
      updatedAt: Number(row.updated_at),
      deleted: Number(row.deleted) === 1,
      data: JSON.parse(decrypt(row.data_enc as string, this.key)),
    };
  }

  get(userId: string, collection: string, id: string): StoredRecord | null {
    const row = this.db
      .prepare('SELECT * FROM records WHERE user_id = ? AND collection = ? AND id = ?')
      .get(userId, collection, id);
    return row ? this.row2rec(row as Record<string, unknown>) : null;
  }

  private nextRev(userId: string): number {
    const row = this.db
      .prepare('UPDATE users SET rev_counter = rev_counter + 1 WHERE id = ? RETURNING rev_counter')
      .get(userId) as { rev_counter: number } | undefined;
    if (!row) throw new Error('user not found');
    return Number(row.rev_counter);
  }

  private write(userId: string, c: Omit<StoredRecord, 'rev'>): number {
    const rev = this.nextRev(userId);
    this.db
      .prepare(
        `INSERT INTO records (user_id, collection, id, rev, updated_at, deleted, data_enc) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, collection, id) DO UPDATE SET rev = excluded.rev, updated_at = excluded.updated_at,
           deleted = excluded.deleted, data_enc = excluded.data_enc`,
      )
      .run(userId, c.collection, c.id, rev, c.updatedAt, c.deleted ? 1 : 0, encrypt(JSON.stringify(c.data), this.key));
    return rev;
  }

  /**
   * Applies pushed changes and returns records changed since `cursor` plus the current
   * version of every pushed record (so the client learns how its changes were resolved).
   */
  sync(userId: string, cursor: number, changes: Change[]) {
    return tx(this.db, () => {
      const touched = new Map<string, true>();
      let conflicts = 0;
      for (const change of changes) {
        const existing = this.get(userId, change.collection, change.id);
        const res = resolveChange(existing, change);
        if (existing && change.baseRev !== existing.rev) conflicts++;
        if (res.action === 'accept') {
          this.write(userId, change);
        } else if (res.action === 'fork') {
          const copyId = randomUUID();
          const name = typeof change.data.name === 'string' ? change.data.name : '';
          this.write(userId, {
            ...change,
            id: copyId,
            data: { ...change.data, id: copyId, name: `${name} (conflict copy)`.trim() },
          });
        }
        touched.set(`${change.collection}/${change.id}`, true);
      }

      const rows = this.db
        .prepare('SELECT * FROM records WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ?')
        .all(userId, cursor, PULL_PAGE + 1) as Record<string, unknown>[];
      const hasMore = rows.length > PULL_PAGE;
      const page = rows.slice(0, PULL_PAGE).map((r) => this.row2rec(r));
      const newCursor = page.length ? page[page.length - 1].rev : cursor;
      const inPage = new Set(page.map((r) => `${r.collection}/${r.id}`));
      const extra: StoredRecord[] = [];
      for (const key of touched.keys()) {
        if (inPage.has(key)) continue;
        const i = key.indexOf('/');
        const rec = this.get(userId, key.slice(0, i), key.slice(i + 1));
        if (rec) extra.push(rec);
      }
      return { cursor: newCursor, hasMore, conflicts, records: [...page, ...extra] };
    });
  }

  /** All of a user's records, decrypted (GDPR access/export). */
  all(userId: string): StoredRecord[] {
    return (this.db.prepare('SELECT * FROM records WHERE user_id = ? ORDER BY rev').all(userId) as Record<string, unknown>[]).map(
      (r) => this.row2rec(r),
    );
  }
}
