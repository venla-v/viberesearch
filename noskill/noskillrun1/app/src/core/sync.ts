import type { BodyweightEntry, Exercise, Settings, SyncMeta, Workout, WorkoutTemplate } from './types';

/**
 * Client side of the sync protocol (NFR-12, NFR-14, TR-3).
 *
 * Every syncable record carries `updatedAt` (last local edit) and `syncedAt`
 * (the server version it is based on). A record is "dirty" when they differ.
 * The client pushes dirty records with their base version; the server detects
 * conflicts (base ≠ server version), resolves them deterministically and
 * returns the canonical versions. See server/src/merge.ts for the rules.
 */

export type SyncKind = 'exercise' | 'template' | 'workout' | 'bodyweight' | 'settings';

export interface SyncData {
  exercises: Exercise[];
  templates: WorkoutTemplate[];
  workouts: Workout[];
  bodyweights: BodyweightEntry[];
  settings: Settings;
}

export interface WireRecord {
  kind: SyncKind;
  id: string;
  updatedAt: number;
  deletedAt: number | null;
  /** Version the client's edit is based on; null if the client never saw a server version. */
  baseUpdatedAt?: number | null;
  data: Record<string, unknown>;
}

export const SETTINGS_ID = 'settings';

export function isDirty(r: SyncMeta): boolean {
  return r.syncedAt !== r.updatedAt;
}

function strip<T extends SyncMeta>(r: T): Record<string, unknown> {
  const { syncedAt: _s, ...rest } = r;
  return rest as Record<string, unknown>;
}

function toWire(kind: SyncKind, r: SyncMeta): WireRecord {
  return {
    kind,
    id: r.id,
    updatedAt: r.updatedAt,
    deletedAt: r.deletedAt ?? null,
    baseUpdatedAt: r.syncedAt ?? null,
    data: strip(r),
  };
}

/** Records to push. Built-in exercises never sync; the unfinished workout is kept local. */
export function collectChanges(d: SyncData): WireRecord[] {
  const out: WireRecord[] = [];
  for (const e of d.exercises) if (!e.builtIn && isDirty(e)) out.push(toWire('exercise', e));
  for (const t of d.templates) if (isDirty(t)) out.push(toWire('template', t));
  for (const w of d.workouts) if (w.endedAt != null && isDirty(w)) out.push(toWire('workout', w));
  for (const b of d.bodyweights) if (isDirty(b)) out.push(toWire('bodyweight', b));
  if (isDirty(d.settings)) out.push(toWire('settings', { ...d.settings, id: SETTINGS_ID }));
  return out;
}

export function keyOf(kind: SyncKind, id: string): string {
  return `${kind}:${id}`;
}

function applyList<T extends SyncMeta>(
  list: T[],
  incoming: WireRecord[],
  pushed: Map<string, number>,
  kind: SyncKind,
): T[] {
  if (incoming.length === 0) return list;
  const byId = new Map(list.map((r) => [r.id, r]));
  for (const rec of incoming) {
    const local = byId.get(rec.id);
    if (local && isDirty(local) && pushed.get(keyOf(kind, rec.id)) !== local.updatedAt) {
      // Edited locally while the sync was in flight (or not part of the push):
      // keep the local edit; it is pushed next time against its old base, so
      // the server can detect and resolve the conflict.
      continue;
    }
    byId.set(rec.id, { ...(rec.data as unknown as T), id: rec.id, updatedAt: rec.updatedAt, deletedAt: rec.deletedAt, syncedAt: rec.updatedAt });
  }
  return [...byId.values()];
}

/**
 * Apply the server's canonical records. `pushed` maps record key → updatedAt
 * that was sent, so edits made during the request are not overwritten.
 */
export function applyServerChanges(d: SyncData, records: WireRecord[], pushed: Map<string, number>): SyncData {
  const of = (k: SyncKind) => records.filter((r) => r.kind === k);
  const settingsRec = of('settings').pop();
  let settings = d.settings;
  if (settingsRec) {
    const local = d.settings;
    const keepLocal = isDirty(local) && pushed.get(keyOf('settings', SETTINGS_ID)) !== local.updatedAt;
    if (!keepLocal) {
      settings = {
        ...local,
        ...(settingsRec.data as Partial<Settings>),
        id: SETTINGS_ID,
        updatedAt: settingsRec.updatedAt,
        syncedAt: settingsRec.updatedAt,
      };
    }
  }
  return {
    exercises: applyList(
      d.exercises,
      of('exercise').map((r) => ({ ...r, data: { ...r.data, builtIn: false } })),
      pushed,
      'exercise',
    ),
    templates: applyList(d.templates, of('template'), pushed, 'template'),
    workouts: applyList(d.workouts, of('workout'), pushed, 'workout'),
    bodyweights: applyList(d.bodyweights, of('bodyweight'), pushed, 'bodyweight'),
    settings,
  };
}

/** Mark every record unsynced, e.g. after signing in to a (different) account. */
export function markAllUnsynced(d: SyncData): SyncData {
  const clear = <T extends SyncMeta>(r: T): T => ({ ...r, syncedAt: undefined });
  return {
    exercises: d.exercises.map(clear),
    templates: d.templates.map(clear),
    workouts: d.workouts.map(clear),
    bodyweights: d.bodyweights.map(clear),
    settings: clear(d.settings),
  };
}

/** Physically drop tombstones the server has confirmed, to keep local storage small. */
export function pruneSyncedTombstones(d: SyncData): SyncData {
  const keep = <T extends SyncMeta>(r: T) => !(r.deletedAt && !isDirty(r));
  return {
    ...d,
    exercises: d.exercises.filter(keep),
    templates: d.templates.filter(keep),
    workouts: d.workouts.filter(keep),
    bodyweights: d.bodyweights.filter(keep),
  };
}
