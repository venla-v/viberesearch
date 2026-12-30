import { AppData, Collection, COLLECTIONS, Syncable } from './types';

export type Changes = Partial<Record<Collection, Syncable[]>>;

/** Local records changed since the last successful sync. Built-in exercises are never sent. */
export function pendingChanges(data: AppData, since = 0): Changes {
  const out: Changes = {};
  for (const c of COLLECTIONS) {
    const list = (data[c] as Syncable[]).filter(r => r.updatedAt > since && !(r as any).builtIn);
    if (list.length) out[c] = list;
  }
  return out;
}

/**
 * Last-write-wins per record by `updatedAt` (NFR-14). Ties keep the local copy.
 * Deletions are tombstones, so a delete on one device is never resurrected by another.
 */
export function mergeChanges(data: AppData, incoming: Changes): AppData {
  const next: AppData = { ...data };
  for (const c of COLLECTIONS) {
    const recs = incoming[c];
    if (!recs?.length) continue;
    const byId = new Map((data[c] as Syncable[]).map(r => [r.id, r]));
    for (const r of recs) {
      const local = byId.get(r.id);
      if (!local || r.updatedAt > local.updatedAt) byId.set(r.id, r);
    }
    (next as any)[c] = [...byId.values()];
  }
  return next;
}
