// App state: one in-memory object, persisted to AsyncStorage on every change (NFR-13).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { BUILT_IN_EXERCISES } from '@/lib/library';
import { dirtyKey, type DataState, type RecordType } from '@/lib/sync';
import type { Exercise, Synced, Workout } from '@/lib/types';

export interface SyncState {
  token?: string;
  email?: string;
  cursor: number;
  dirty: string[];
  lastSyncAt?: number;
  error?: string;
}

export interface AppState extends DataState {
  active: Workout | null;
  sync: SyncState;
  loaded: boolean;
}

// shortcut: whole-state JSON in AsyncStorage (localStorage on web, ~5 MB); move to SQLite if histories outgrow it.
const DATA_KEY = 'gym.data.v1';
const ACTIVE_KEY = 'gym.active.v1';

export const emptyData = (): Omit<AppState, 'loaded'> => ({
  exercises: {}, templates: {}, workouts: {}, bodyweights: {},
  settings: { id: 'settings', unit: 'kg', updatedAt: 0 },
  active: null,
  sync: { cursor: 0, dirty: [] },
});

let state: AppState = { ...emptyData(), loaded: false };
const listeners = new Set<() => void>();
let writes = Promise.resolve();

export const getState = () => state;

export function setState(fn: (s: AppState) => AppState) {
  const prev = state;
  state = fn(state);
  if (state === prev) return;
  listeners.forEach((l) => l());
  if (!state.loaded) return;
  const { active, loaded, ...data } = state;
  const activeChanged = active !== prev.active;
  const dataChanged = (Object.keys(data) as (keyof typeof data)[]).some((k) => data[k] !== prev[k]);
  // Writes are chained so they land in order.
  writes = writes.then(async () => {
    try {
      if (activeChanged) await (active ? AsyncStorage.setItem(ACTIVE_KEY, JSON.stringify(active)) : AsyncStorage.removeItem(ACTIVE_KEY));
      if (dataChanged) await AsyncStorage.setItem(DATA_KEY, JSON.stringify(data));
    } catch (e) {
      console.error('Saving data failed', e);
    }
  });
}

export const flushWrites = () => writes;

export async function loadState() {
  const [data, active] = await Promise.all([AsyncStorage.getItem(DATA_KEY), AsyncStorage.getItem(ACTIVE_KEY)]);
  setState(() => ({ ...emptyData(), ...(data ? JSON.parse(data) : {}), active: active ? JSON.parse(active) : null, loaded: true }));
}

export function subscribe(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

/** Subscribe to a slice. The selector must return a value already in state (stable reference). */
export const useStore = <T,>(sel: (s: AppState) => T): T => useSyncExternalStore(subscribe, () => sel(state), () => sel(state));

const MAP = { exercise: 'exercises', template: 'templates', workout: 'workouts', bodyweight: 'bodyweights' } as const;
type MapType = keyof typeof MAP;

const markDirty = (s: AppState, type: RecordType, id: string): SyncState => {
  const key = dirtyKey(type, id);
  return s.sync.dirty.includes(key) ? s.sync : { ...s.sync, dirty: [...s.sync.dirty, key] };
};

/** Insert or replace a synced record, stamping its edit time and queueing it for sync. */
export function put<T extends Synced>(type: MapType, record: T) {
  const rec = { ...record, updatedAt: Math.max(Date.now(), record.updatedAt + 1) };
  setState((s) => ({ ...s, [MAP[type]]: { ...s[MAP[type]], [rec.id]: rec }, sync: markDirty(s, type, rec.id) }));
  return rec;
}

/** Deletion keeps a tombstone so the deletion can sync to other devices. */
export function remove(type: MapType, id: string) {
  setState((s) => ({
    ...s,
    [MAP[type]]: { ...s[MAP[type]], [id]: { id, updatedAt: Date.now(), deleted: true } },
    sync: markDirty(s, type, id),
  }));
}

export function setUnit(unit: 'kg' | 'lb') {
  setState((s) => ({ ...s, settings: { ...s.settings, unit, updatedAt: Date.now() }, sync: markDirty(s, 'settings', 'settings') }));
}

export const live = <T extends Synced>(map: Record<string, T>) => Object.values(map).filter((r) => !r.deleted);

const builtInById = new Map(BUILT_IN_EXERCISES.map((e) => [e.id, e]));
export function exerciseById(id: string, s: AppState = state): Exercise | undefined {
  return builtInById.get(id) ?? s.exercises[id];
}
export const allExercises = (s: AppState) => [...BUILT_IN_EXERCISES, ...live(s.exercises)];
