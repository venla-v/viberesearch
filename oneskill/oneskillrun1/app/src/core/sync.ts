import type { SyncedRecord } from './types';

/**
 * Sync model (NFR-12, NFR-14):
 * - Every record has `updatedAt`; deletions are tombstones (`deleted: true`).
 * - The client pushes records changed since its last successful push and pulls
 *   everything the server changed since the client's cursor.
 * - Conflicts are resolved per record with last-writer-wins on `updatedAt`.
 *   Ties go to the server copy so that every device converges on the same value.
 * - The losing version is never dropped silently: the server keeps it in a
 *   conflict archive (included in the account data export), and the client
 *   reports how many conflicts were resolved.
 */

export const COLLECTIONS = ['exercises', 'templates', 'sessions', 'bodyweight', 'settings'] as const;
export type Collection = (typeof COLLECTIONS)[number];

export interface ChangeRecord {
  collection: Collection;
  id: string;
  updatedAt: number;
  deleted: boolean;
  data: SyncedRecord;
}

export interface SyncRequest {
  cursor: number;
  changes: ChangeRecord[];
}

export interface SyncResponse {
  cursor: number;
  changes: ChangeRecord[];
  conflicts: number;
}

/** True when `incoming` should replace `current` (last-writer-wins, ties keep current). */
export function incomingWins(current: SyncedRecord | undefined, incoming: SyncedRecord): boolean {
  if (!current) return true;
  return incoming.updatedAt > current.updatedAt;
}

/**
 * Merges remote records into a local list. Remote wins ties (it is the server's
 * resolved state). Returns the same array instance when nothing changed.
 */
export function mergeRemote<T extends SyncedRecord>(local: T[], remote: T[]): T[] {
  if (remote.length === 0) return local;
  const byId = new Map(local.map((r) => [r.id, r]));
  let changed = false;
  for (const r of remote) {
    const cur = byId.get(r.id);
    if (!cur || r.updatedAt >= cur.updatedAt) {
      if (cur !== r) changed = true;
      byId.set(r.id, r);
    }
  }
  return changed ? [...byId.values()] : local;
}

/** Records modified after `since` (local clock), as change records. */
export function localChanges<T extends SyncedRecord>(collection: Collection, records: T[], since: number): ChangeRecord[] {
  return records
    .filter((r) => r.updatedAt > since)
    .map((r) => ({ collection, id: r.id, updatedAt: r.updatedAt, deleted: !!r.deleted, data: r }));
}
