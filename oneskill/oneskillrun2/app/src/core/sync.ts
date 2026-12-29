import { COLLECTIONS, type CollectionName, type DataState, type ID, type SyncMeta } from './types';

/**
 * Client side of the sync protocol (TR-3, NFR-12, NFR-14).
 *
 * - Every local change marks the record dirty (`${collection}/${id}`).
 * - A sync pushes dirty records with the server revision they were based on (`baseRev`)
 *   and pulls every record changed since the last cursor.
 * - The server resolves conflicts (see server/src/sync.ts); the client applies whatever
 *   the server returns, except records edited locally while the request was in flight.
 */

export type DirtyMap = Record<string, true>;

export interface SyncChange {
  collection: CollectionName;
  id: ID;
  baseRev?: number;
  updatedAt: number;
  deleted: boolean;
  data: unknown;
}

export interface RemoteRecord {
  collection: CollectionName;
  id: ID;
  rev: number;
  updatedAt: number;
  deleted: boolean;
  data: Record<string, unknown>;
}

export interface SyncRequest {
  cursor: number;
  changes: SyncChange[];
}

export interface SyncResponse {
  cursor: number;
  records: RemoteRecord[];
  conflicts: number;
}

export function dirtyKey(collection: CollectionName, id: ID): string {
  return `${collection}/${id}`;
}

export function parseDirtyKey(key: string): { collection: CollectionName; id: ID } | null {
  const i = key.indexOf('/');
  if (i < 0) return null;
  const collection = key.slice(0, i) as CollectionName;
  if (!COLLECTIONS.includes(collection)) return null;
  return { collection, id: key.slice(i + 1) };
}

/** Strip local-only fields before sending. */
function toWire(record: SyncMeta): Record<string, unknown> {
  const { rev: _rev, ...rest } = record;
  return rest;
}

export function collectChanges(state: DataState, dirty: DirtyMap): SyncChange[] {
  const out: SyncChange[] = [];
  for (const key of Object.keys(dirty)) {
    const parsed = parseDirtyKey(key);
    if (!parsed) continue;
    const rec = (state[parsed.collection] as Record<ID, SyncMeta>)[parsed.id];
    if (!rec) continue;
    out.push({
      collection: parsed.collection,
      id: parsed.id,
      baseRev: rec.rev,
      updatedAt: rec.updatedAt,
      deleted: !!rec.deleted,
      data: toWire(rec),
    });
  }
  return out;
}

/**
 * Applies the server's response.
 * @param pushed updatedAt of each record at the moment it was pushed. If the local copy
 *   changed after that (edited during the request) it is kept and stays dirty.
 */
export function applyRemote(
  state: DataState,
  dirty: DirtyMap,
  pushed: Map<string, number>,
  records: RemoteRecord[],
): { state: DataState; dirty: DirtyMap } {
  const next: DataState = { ...state };
  const touched = new Set<CollectionName>();
  const nextDirty: DirtyMap = { ...dirty };

  for (const r of records) {
    if (!COLLECTIONS.includes(r.collection)) continue;
    const key = dirtyKey(r.collection, r.id);
    const local = (state[r.collection] as Record<ID, SyncMeta>)[r.id];
    if (nextDirty[key]) {
      const pushedAt = pushed.get(key);
      const unchangedSincePush = pushedAt !== undefined && local && local.updatedAt === pushedAt;
      if (!unchangedSincePush) continue; // local edit in flight: keep it, push next time
      delete nextDirty[key];
    }
    if (!touched.has(r.collection)) {
      (next as Record<string, unknown>)[r.collection] = { ...state[r.collection] };
      touched.add(r.collection);
    }
    const record = { ...r.data, id: r.id, updatedAt: r.updatedAt, deleted: r.deleted || undefined, rev: r.rev };
    (next[r.collection] as Record<ID, unknown>)[r.id] = record;
  }

  // Pushed records the server did not mention (should not happen) stay dirty for the next sync.
  return { state: next, dirty: nextDirty };
}

/** Marks every record in the state dirty (used when a guest signs in so local data gets uploaded). */
export function markAllDirty(state: DataState): DirtyMap {
  const d: DirtyMap = {};
  for (const c of COLLECTIONS) for (const id of Object.keys(state[c])) d[dirtyKey(c, id)] = true;
  return d;
}

/** Forget server revisions (used when switching accounts). */
export function clearRevs(state: DataState): DataState {
  const next = { ...state } as DataState;
  for (const c of COLLECTIONS) {
    const coll: Record<ID, SyncMeta> = {};
    for (const [id, rec] of Object.entries(state[c] as Record<ID, SyncMeta>)) {
      const { rev: _rev, ...rest } = rec;
      coll[id] = rest;
    }
    (next as Record<string, unknown>)[c] = coll;
  }
  return next;
}
