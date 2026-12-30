// Client side of sync: pure helpers to collect local changes and merge server records (NFR-12, NFR-14).
import type { BodyweightEntry, Exercise, Settings, Synced, Template, Workout } from './types';

export type RecordType = 'exercise' | 'template' | 'workout' | 'bodyweight' | 'settings';

export interface DataState {
  exercises: Record<string, Exercise>; // custom exercises only
  templates: Record<string, Template>;
  workouts: Record<string, Workout>;
  bodyweights: Record<string, BodyweightEntry>;
  settings: Settings;
}

export interface SyncRecord {
  type: RecordType;
  id: string;
  updatedAt: number;
  deleted: boolean;
  data: unknown;
}

const MAPS = { exercise: 'exercises', template: 'templates', workout: 'workouts', bodyweight: 'bodyweights' } as const;

export const dirtyKey = (type: RecordType, id: string) => `${type}:${id}`;

export function getRecord(data: DataState, type: RecordType, id: string): Synced | undefined {
  return type === 'settings' ? data.settings : data[MAPS[type]][id];
}

export function collectChanges(data: DataState, dirty: string[]): SyncRecord[] {
  return dirty.flatMap((key) => {
    const i = key.indexOf(':');
    const type = key.slice(0, i) as RecordType;
    const rec = getRecord(data, type, key.slice(i + 1));
    return rec ? [{ type, id: rec.id, updatedAt: rec.updatedAt, deleted: !!rec.deleted, data: rec.deleted ? null : rec }] : [];
  });
}

/** Every local record, used to upload everything after signing in to an account. */
export function allKeys(data: DataState): string[] {
  const keys = [dirtyKey('settings', data.settings.id)];
  for (const type of Object.keys(MAPS) as (keyof typeof MAPS)[]) {
    for (const id of Object.keys(data[MAPS[type]])) keys.push(dirtyKey(type, id));
  }
  return keys;
}

/**
 * Applies server records. A server record replaces the local copy unless the local copy was
 * edited later (it is then still dirty and will be pushed on the next sync).
 */
export function applyRemote(data: DataState, records: SyncRecord[]): DataState {
  const next: DataState = { ...data, exercises: { ...data.exercises }, templates: { ...data.templates }, workouts: { ...data.workouts }, bodyweights: { ...data.bodyweights } };
  for (const r of records) {
    const local = getRecord(next, r.type, r.id);
    if (local && local.updatedAt > r.updatedAt) continue;
    const value = (r.deleted ? { id: r.id, updatedAt: r.updatedAt, deleted: true } : { ...(r.data as object), id: r.id, updatedAt: r.updatedAt }) as never;
    if (r.type === 'settings') {
      if (!r.deleted) next.settings = value;
    } else {
      (next[MAPS[r.type]] as Record<string, Synced>)[r.id] = value;
    }
  }
  return next;
}

/** After a successful push, drops dirty keys whose record has not changed since it was sent. */
export function remainingDirty(data: DataState, dirty: string[], sent: SyncRecord[]): string[] {
  const sentAt = new Map(sent.map((s) => [dirtyKey(s.type, s.id), s.updatedAt]));
  return dirty.filter((key) => {
    const i = key.indexOf(':');
    const rec = getRecord(data, key.slice(0, i) as RecordType, key.slice(i + 1));
    return rec != null && sentAt.get(key) !== rec.updatedAt;
  });
}
