// Pure state transitions on AppData, including bookkeeping for sync.
// Every change to a synced record marks it pending; deletions leave a
// tombstone so the deletion can be propagated (NFR-12, NFR-14).

import type {
  AppData,
  BodyweightEntry,
  Exercise,
  RecordKey,
  RecordType,
  Settings,
  SyncState,
  Template,
  Workout,
} from './types';
import { emptyData } from './types';

export interface RecordChange {
  type: RecordType;
  id: string;
  updatedAt: number;
  deleted: boolean;
  data: unknown | null;
  /** Server sequence number (only on changes coming from the server). */
  seq?: number;
}

export function recordKey(type: RecordType, id: string): RecordKey {
  return `${type}:${id}`;
}

export function parseRecordKey(key: string): { type: RecordType; id: string } | null {
  const i = key.indexOf(':');
  if (i < 0) return null;
  const type = key.slice(0, i) as RecordType;
  if (!['exercise', 'template', 'workout', 'bodyweight', 'settings'].includes(type)) return null;
  return { type, id: key.slice(i + 1) };
}

function markPending(sync: SyncState, key: string): SyncState {
  const tombstones = { ...sync.tombstones };
  delete tombstones[key];
  return { ...sync, pending: { ...sync.pending, [key]: true }, tombstones };
}

function markDeleted(sync: SyncState, key: string, now: number): SyncState {
  return { ...sync, pending: { ...sync.pending, [key]: true }, tombstones: { ...sync.tombstones, [key]: now } };
}

type CollectionName = 'exercises' | 'templates' | 'workouts' | 'bodyweight';

const COLLECTION_OF: Record<Exclude<RecordType, 'settings'>, CollectionName> = {
  exercise: 'exercises',
  template: 'templates',
  workout: 'workouts',
  bodyweight: 'bodyweight',
};

export function putExercise(d: AppData, e: Exercise): AppData {
  return { ...d, exercises: { ...d.exercises, [e.id]: e }, sync: markPending(d.sync, recordKey('exercise', e.id)) };
}

export function putTemplate(d: AppData, t: Template): AppData {
  return { ...d, templates: { ...d.templates, [t.id]: t }, sync: markPending(d.sync, recordKey('template', t.id)) };
}

/** Templates can be deleted without affecting past workouts based on them (TR-10). */
export function deleteTemplate(d: AppData, id: string, now: number): AppData {
  if (!d.templates[id]) return d;
  const templates = { ...d.templates };
  delete templates[id];
  return { ...d, templates, sync: markDeleted(d.sync, recordKey('template', id), now) };
}

export function putWorkout(d: AppData, w: Workout): AppData {
  return { ...d, workouts: { ...d.workouts, [w.id]: w }, sync: markPending(d.sync, recordKey('workout', w.id)) };
}

export function deleteWorkout(d: AppData, id: string, now: number): AppData {
  if (!d.workouts[id]) return d;
  const workouts = { ...d.workouts };
  delete workouts[id];
  return { ...d, workouts, sync: markDeleted(d.sync, recordKey('workout', id), now) };
}

export function putBodyweight(d: AppData, e: BodyweightEntry): AppData {
  // One entry per date: replacing an existing date keeps a single value.
  const existing = Object.values(d.bodyweight).find((b) => b.date === e.date && b.id !== e.id);
  let next = d;
  if (existing) next = deleteBodyweight(next, existing.id, e.updatedAt);
  return {
    ...next,
    bodyweight: { ...next.bodyweight, [e.id]: e },
    sync: markPending(next.sync, recordKey('bodyweight', e.id)),
  };
}

export function deleteBodyweight(d: AppData, id: string, now: number): AppData {
  if (!d.bodyweight[id]) return d;
  const bodyweight = { ...d.bodyweight };
  delete bodyweight[id];
  return { ...d, bodyweight, sync: markDeleted(d.sync, recordKey('bodyweight', id), now) };
}

export function putSettings(d: AppData, s: Settings): AppData {
  return { ...d, settings: s, sync: markPending(d.sync, recordKey('settings', 'settings')) };
}

export function setActiveWorkout(d: AppData, w: Workout | null): AppData {
  return { ...d, active: w };
}

/** Finishing moves the active workout into history. */
export function commitActiveWorkout(d: AppData, finished: Workout): AppData {
  return putWorkout({ ...d, active: null }, finished);
}

// ---------------------------------------------------------------------------
// Sync

/** Changes to send to the server: every pending record or tombstone. */
export function collectPendingChanges(d: AppData): RecordChange[] {
  const out: RecordChange[] = [];
  for (const key of Object.keys(d.sync.pending)) {
    const parsed = parseRecordKey(key);
    if (!parsed) continue;
    const deletedAt = d.sync.tombstones[key];
    if (deletedAt !== undefined) {
      out.push({ type: parsed.type, id: parsed.id, updatedAt: deletedAt, deleted: true, data: null });
      continue;
    }
    const rec = getRecord(d, parsed.type, parsed.id);
    if (rec) out.push({ type: parsed.type, id: parsed.id, updatedAt: rec.updatedAt, deleted: false, data: rec });
  }
  return out;
}

export function getRecord(d: AppData, type: RecordType, id: string): { updatedAt: number } | undefined {
  if (type === 'settings') return d.settings;
  return d[COLLECTION_OF[type]][id];
}

/** Marks every local record pending, e.g. when a local-only user creates an account. */
export function markAllPending(d: AppData): AppData {
  const pending: Record<string, true> = { ...d.sync.pending };
  for (const id of Object.keys(d.exercises)) pending[recordKey('exercise', id)] = true;
  for (const id of Object.keys(d.templates)) pending[recordKey('template', id)] = true;
  for (const id of Object.keys(d.workouts)) pending[recordKey('workout', id)] = true;
  for (const id of Object.keys(d.bodyweight)) pending[recordKey('bodyweight', id)] = true;
  if (d.settings.updatedAt > 0) pending[recordKey('settings', 'settings')] = true;
  return { ...d, sync: { ...d.sync, pending } };
}

function localUpdatedAt(d: AppData, key: string, type: RecordType, id: string): number | undefined {
  const t = d.sync.tombstones[key];
  if (t !== undefined) return t;
  return getRecord(d, type, id)?.updatedAt;
}

/**
 * Applies a sync response.
 *
 * - `sent` are the changes included in the request. A pending flag is cleared
 *   only if the record was not modified again while the request was in flight.
 * - `incoming` are server changes since our cursor (may include our own).
 *   A server change replaces local state unless the local record has a newer
 *   pending edit (last-writer-wins by modification time; the server keeps the
 *   overwritten version in its history table, so nothing is silently lost).
 */
export function applySyncResponse(
  d: AppData,
  sent: RecordChange[],
  incoming: RecordChange[],
  cursor: number,
  now: number,
): AppData {
  const sync: SyncState = {
    ...d.sync,
    pending: { ...d.sync.pending },
    tombstones: { ...d.sync.tombstones },
  };
  const next: AppData = {
    ...d,
    exercises: { ...d.exercises },
    templates: { ...d.templates },
    workouts: { ...d.workouts },
    bodyweight: { ...d.bodyweight },
    sync,
  };

  for (const s of sent) {
    const key = recordKey(s.type, s.id);
    const current = localUpdatedAt(d, key, s.type, s.id);
    if (current === undefined || current <= s.updatedAt) {
      delete sync.pending[key];
      if (s.deleted) delete sync.tombstones[key];
    }
  }

  for (const c of incoming) {
    const key = recordKey(c.type, c.id);
    if (sync.pending[key]) {
      const local = localUpdatedAt(next, key, c.type, c.id);
      if (local !== undefined && local > c.updatedAt) continue; // our newer edit wins; it will be pushed
      delete sync.pending[key];
    }
    delete sync.tombstones[key];
    if (c.type === 'settings') {
      if (!c.deleted && c.data) next.settings = { ...d.settings, ...(c.data as Settings) };
      continue;
    }
    const coll = next[COLLECTION_OF[c.type]] as Record<string, unknown>;
    if (c.deleted) delete coll[c.id];
    else if (c.data) coll[c.id] = c.data;
  }

  sync.cursor = Math.max(d.sync.cursor, cursor);
  sync.lastSyncAt = now;
  sync.lastError = null;
  return next;
}

/** Data kept on the device after sign-out or account deletion: settings only. */
export function signedOutData(d: AppData): AppData {
  const fresh = emptyData();
  return { ...fresh, settings: { ...d.settings, updatedAt: 0 } };
}

export function hasPendingChanges(d: AppData): boolean {
  return Object.keys(d.sync.pending).length > 0;
}
