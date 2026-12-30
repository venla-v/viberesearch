import { DEFAULT_SETTINGS, type BodyweightEntry, type Exercise, type Settings, type Template, type Workout } from './types';

/**
 * The synced part of the local database, plus per-record sync metadata.
 * Pure functions only: the store wraps these, and tests call them directly.
 */
export interface CollectionTypes {
  exercises: Exercise;
  templates: Template;
  workouts: Workout;
  bodyweights: BodyweightEntry;
  settings: Settings;
}
export type CollectionName = keyof CollectionTypes;
export const COLLECTION_NAMES: CollectionName[] = ['exercises', 'templates', 'workouts', 'bodyweights', 'settings'];

export interface RecordMeta {
  /** Server revision this device last saw for the record (0 = never synced). */
  rev: number;
  /** Changed locally since the last successful sync. */
  dirty: boolean;
  /** Local change counter, to spot edits made while a sync was in flight. */
  v: number;
  deleted?: boolean;
}

export interface DataState {
  exercises: Record<string, Exercise>;
  templates: Record<string, Template>;
  workouts: Record<string, Workout>;
  bodyweights: Record<string, BodyweightEntry>;
  settings: { settings: Settings };
  meta: Record<string, RecordMeta>;
  /** Highest server revision pulled so far. */
  lastRev: number;
  /** The account this data is synced with; undefined while the app is used without an account. */
  ownerId?: string;
}

export const emptyData = (): DataState => ({
  exercises: {}, templates: {}, workouts: {}, bodyweights: {}, settings: { settings: DEFAULT_SETTINGS }, meta: {}, lastRev: 0,
});

const key = (c: CollectionName, id: string) => `${c}/${id}`;

function touchMeta(state: DataState, c: CollectionName, id: string, deleted: boolean): Record<string, RecordMeta> {
  const k = key(c, id);
  const m = state.meta[k];
  const meta = { ...state.meta };
  if (deleted && (!m || m.rev === 0)) delete meta[k]; // never reached the server: nothing to sync
  else meta[k] = { rev: m?.rev ?? 0, dirty: true, v: (m?.v ?? 0) + 1, ...(deleted ? { deleted: true } : {}) };
  return meta;
}

export function putRecord<C extends CollectionName>(state: DataState, c: C, record: CollectionTypes[C]): DataState {
  return {
    ...state,
    [c]: { ...(state[c] as Record<string, unknown>), [record.id]: record },
    meta: touchMeta(state, c, record.id, false),
  };
}

export function deleteRecord(state: DataState, c: CollectionName, id: string): DataState {
  const coll = { ...(state[c] as Record<string, unknown>) };
  delete coll[id];
  return { ...state, [c]: coll, meta: touchMeta(state, c, id, true) };
}

export interface Change {
  collection: CollectionName;
  id: string;
  baseRev: number;
  updatedAt: number;
  deleted: boolean;
  data: Record<string, unknown> | null;
  v: number;
}

export function pendingChanges(state: DataState): Change[] {
  const out: Change[] = [];
  for (const [k, m] of Object.entries(state.meta)) {
    if (!m.dirty) continue;
    const slash = k.indexOf('/');
    const collection = k.slice(0, slash) as CollectionName;
    const id = k.slice(slash + 1);
    const rec = (state[collection] as Record<string, { updatedAt: number }>)[id];
    if (!m.deleted && !rec) continue;
    out.push({
      collection, id, baseRev: m.rev, v: m.v, deleted: !!m.deleted,
      updatedAt: rec?.updatedAt ?? Date.now(),
      data: m.deleted ? null : (rec as unknown as Record<string, unknown>),
    });
  }
  return out;
}

export interface ServerRecord {
  collection: CollectionName;
  id: string;
  rev: number;
  updatedAt: number;
  deleted: boolean;
  data: Record<string, unknown> | null;
}

/**
 * Apply the server's answer to a sync. Records changed locally while the request was
 * in flight keep their local version and stay dirty, so the next sync sends them.
 */
export function applySyncResult(state: DataState, sent: Change[], result: { rev: number; changes: ServerRecord[] }): DataState {
  const sentByKey = new Map(sent.map((c) => [key(c.collection, c.id), c]));
  let next: DataState = { ...state, meta: { ...state.meta } };
  for (const sc of result.changes) {
    if (!COLLECTION_NAMES.includes(sc.collection)) continue;
    const k = key(sc.collection, sc.id);
    const m = next.meta[k];
    const s = sentByKey.get(k);
    if (m?.dirty && (!s || s.v !== m.v)) {
      // Local edit newer than what the server has. If we sent an earlier version, the
      // server revision is ours, so adopt it; otherwise keep the old base to let the server detect the conflict.
      if (s) next.meta[k] = { ...m, rev: sc.rev };
      continue;
    }
    const coll = { ...(next[sc.collection] as Record<string, unknown>) };
    if (sc.deleted || !sc.data) delete coll[sc.id];
    else coll[sc.id] = sc.data;
    next = { ...next, [sc.collection]: coll };
    next.meta[k] = { rev: sc.rev, dirty: false, v: m?.v ?? 0, ...(sc.deleted ? { deleted: true } : {}) };
  }
  // Sent records the server answered for are clean now, even when it returned nothing for them.
  for (const [k, s] of sentByKey) {
    const m = next.meta[k];
    if (m?.dirty && m.v === s.v) {
      if (s.deleted && m.rev === 0) delete next.meta[k];
      else next.meta[k] = { ...m, dirty: false };
    }
  }
  return { ...next, lastRev: Math.max(state.lastRev, result.rev) };
}

/** When linking local data to an account, every local record must be uploaded as new. */
export function markAllForUpload(state: DataState): DataState {
  const meta: Record<string, RecordMeta> = {};
  for (const c of COLLECTION_NAMES) {
    for (const id of Object.keys(state[c] as Record<string, unknown>)) {
      if (c === 'settings' && state.settings.settings.updatedAt === 0) continue; // untouched defaults
      meta[key(c, id)] = { rev: 0, dirty: true, v: (state.meta[key(c, id)]?.v ?? 0) + 1 };
    }
  }
  return { ...state, meta, lastRev: 0, ownerId: undefined };
}
