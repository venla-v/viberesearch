/**
 * Client side of sync (TR-3, NFR-12, NFR-14). Pure functions; the network call lives in
 * state/syncService.ts.
 *
 * Model: every record carries updatedAt (and a deletedAt tombstone). Changed records are
 * tracked in `dirty`. A sync pushes dirty records and pulls everything the server has
 * received since our cursor. Conflicts are resolved per record, last-writer-wins by
 * updatedAt, with one rule so training data is never lost silently: when the server
 * rejects our edited workout or template because another device saved a newer version,
 * our version is kept as a separate "conflict copy" next to the server version.
 */
import { newId } from './ids';
import type {
  BodyweightEntry,
  CollectionName,
  Exercise,
  Settings,
  SyncMeta,
  WorkoutSession,
  WorkoutTemplate,
} from './types';
import { COLLECTIONS } from './types';

export interface Collections {
  exercises: Record<string, Exercise>;
  templates: Record<string, WorkoutTemplate>;
  workouts: Record<string, WorkoutSession>;
  bodyweights: Record<string, BodyweightEntry>;
  settings: Record<string, Settings>;
}

export const emptyCollections = (): Collections => ({
  exercises: {},
  templates: {},
  workouts: {},
  bodyweights: {},
  settings: {},
});

export type DirtySet = Record<string, true>;

export const dirtyKey = (c: CollectionName, id: string) => `${c}:${id}`;

export function parseDirtyKey(k: string): { collection: CollectionName; id: string } | null {
  const i = k.indexOf(':');
  if (i < 0) return null;
  const collection = k.slice(0, i) as CollectionName;
  if (!COLLECTIONS.includes(collection)) return null;
  return { collection, id: k.slice(i + 1) };
}

export interface SyncRecord {
  collection: CollectionName;
  id: string;
  updatedAt: number;
  deletedAt: number | null;
  data: SyncMeta & Record<string, unknown>;
}

export interface SyncRequest {
  cursor: number;
  changes: SyncRecord[];
}

export interface SyncResponse {
  /** Records the server stored from our push. */
  accepted: { collection: CollectionName; id: string; updatedAt: number }[];
  /** Records the server refused because it holds a newer version; that version is given. */
  conflicts: SyncRecord[];
  /** Everything changed on the server since our cursor (may include our own accepted pushes). */
  changes: SyncRecord[];
  cursor: number;
}

export function buildPush(cols: Collections, dirty: DirtySet): SyncRecord[] {
  const out: SyncRecord[] = [];
  for (const k of Object.keys(dirty)) {
    const p = parseDirtyKey(k);
    if (!p) continue;
    const rec = (cols[p.collection] as Record<string, SyncMeta>)[p.id];
    if (!rec) continue;
    out.push(toSyncRecord(p.collection, rec));
  }
  return out;
}

export function toSyncRecord(collection: CollectionName, rec: SyncMeta): SyncRecord {
  return {
    collection,
    id: rec.id,
    updatedAt: rec.updatedAt,
    deletedAt: rec.deletedAt ?? null,
    data: rec as SyncMeta & Record<string, unknown>,
  };
}

/** Content equality ignoring sync metadata, used to avoid pointless conflict copies. */
function sameContent(a: unknown, b: unknown): boolean {
  const strip = (x: unknown) => {
    const { updatedAt: _u, ...rest } = x as Record<string, unknown>;
    return JSON.stringify(rest, Object.keys(rest).sort());
  };
  return strip(a) === strip(b);
}

export interface MergeResult {
  collections: Collections;
  dirty: DirtySet;
  cursor: number;
  conflictCopies: number;
}

export function mergeSyncResponse(
  cols: Collections,
  dirty: DirtySet,
  pushed: SyncRecord[],
  res: SyncResponse,
  now: number,
  conflictSuffix = '(conflict copy)',
): MergeResult {
  const next: Collections = {
    exercises: { ...cols.exercises },
    templates: { ...cols.templates },
    workouts: { ...cols.workouts },
    bodyweights: { ...cols.bodyweights },
    settings: { ...cols.settings },
  };
  const nextDirty: DirtySet = { ...dirty };
  const get = (c: CollectionName) => next[c] as Record<string, SyncMeta>;
  const pushedBy = new Map(pushed.map((r) => [dirtyKey(r.collection, r.id), r]));
  let conflictCopies = 0;

  // 1. Our accepted pushes: clean, unless the record changed again while syncing.
  for (const a of res.accepted) {
    const k = dirtyKey(a.collection, a.id);
    const local = get(a.collection)[a.id];
    if (!local || local.updatedAt === a.updatedAt) delete nextDirty[k];
  }

  // 2. Conflicts: server version wins; keep our edited workout/template as a copy.
  for (const c of res.conflicts) {
    const k = dirtyKey(c.collection, c.id);
    const local = get(c.collection)[c.id];
    const ours = pushedBy.get(k)?.data ?? local;
    if (
      ours &&
      !ours.deletedAt &&
      !c.deletedAt &&
      (c.collection === 'workouts' || c.collection === 'templates') &&
      !sameContent(ours, c.data)
    ) {
      const copyId = newId();
      const name = (ours as unknown as { name: string }).name;
      get(c.collection)[copyId] = {
        ...ours,
        id: copyId,
        name: `${name} ${conflictSuffix}`,
        updatedAt: now,
      } as SyncMeta;
      nextDirty[dirtyKey(c.collection, copyId)] = true;
      conflictCopies++;
    }
    get(c.collection)[c.id] = c.data;
    delete nextDirty[k];
  }

  // 3. Pulled changes: apply unless we hold a newer unsynced local edit.
  for (const r of res.changes) {
    const k = dirtyKey(r.collection, r.id);
    const local = get(r.collection)[r.id];
    if (local && nextDirty[k] && local.updatedAt > r.updatedAt) continue;
    if (local && local.updatedAt > r.updatedAt) continue;
    get(r.collection)[r.id] = r.data;
    if (local && local.updatedAt <= r.updatedAt) delete nextDirty[k];
  }

  return { collections: next, dirty: nextDirty, cursor: res.cursor, conflictCopies };
}

/** Marks every local record dirty, e.g. when first signing in so local data gets uploaded. */
export function markAllDirty(cols: Collections): DirtySet {
  const d: DirtySet = {};
  for (const c of COLLECTIONS) {
    for (const id of Object.keys(cols[c])) d[dirtyKey(c, id)] = true;
  }
  return d;
}
