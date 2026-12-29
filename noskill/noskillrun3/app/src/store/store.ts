// Application state container. State is held in memory, persisted to local
// storage on every change (offline-first, TR-3) and synced to the backend in
// the background when the user has an account.

import { useSyncExternalStore } from 'react';
import { emptyData, type AppData } from '../core/types';
import * as storage from '../platform/storage';

type Listener = () => void;

const PERSISTED: (keyof AppData)[] = [
  'exercises',
  'templates',
  'workouts',
  'bodyweight',
  'settings',
  'active',
  'sync',
  'account',
];
const KEY_PREFIX = 'v1.';

let state: AppData = emptyData();
let loaded = false;
const listeners = new Set<Listener>();
const changeHooks = new Set<(prev: AppData, next: AppData) => void>();

export function getState(): AppData {
  return state;
}

export function isLoaded(): boolean {
  return loaded;
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Called after every state change; used by the sync engine. */
export function onChange(hook: (prev: AppData, next: AppData) => void): () => void {
  changeHooks.add(hook);
  return () => changeHooks.delete(hook);
}

// Per-key write queue: writes for one key happen in order, and if several
// changes pile up while a write is in flight only the latest is written.
const writing = new Map<string, Promise<void>>();
const queued = new Map<string, string>();

const FAST_KEYS: (keyof AppData)[] = ['active'];

function persist(key: keyof AppData, value: unknown) {
  const json = JSON.stringify(value);
  if (FAST_KEYS.includes(key)) {
    if (value === null) {
      // Clearing (e.g. finishing a workout, which also writes history): only
      // drop the synchronous copy once every other write is on disk, so a
      // crash in between can never lose the workout.
      void Promise.resolve()
        .then(flushWrites)
        .then(() => {
          if (state[key] === null) storage.setItemSync(KEY_PREFIX + key + '.sync', null);
        });
    } else {
      storage.setItemSync(KEY_PREFIX + key + '.sync', json);
    }
  }
  queued.set(key, json);
  if (writing.has(key)) return;
  const loop = async () => {
    while (queued.has(key)) {
      const v = queued.get(key) as string;
      queued.delete(key);
      try {
        await storage.setItem(KEY_PREFIX + key, v);
      } catch (e) {
        console.error(`Failed to save ${key}`, e);
      }
    }
    writing.delete(key);
  };
  writing.set(key, loop());
}

/** Resolves when all pending writes are on disk (used before sign-out etc.). */
export async function flushWrites(): Promise<void> {
  while (writing.size) await Promise.all([...writing.values()]);
}

export function update(fn: (d: AppData) => AppData): void {
  const prev = state;
  const next = fn(prev);
  if (next === prev) return;
  state = next;
  for (const key of PERSISTED) if (prev[key] !== next[key]) persist(key, next[key]);
  for (const l of listeners) l();
  for (const h of changeHooks) h(prev, next);
}

export async function loadState(): Promise<void> {
  const base = emptyData();
  const loadedData: Partial<AppData> = {};
  await Promise.all(
    PERSISTED.map(async (key) => {
      try {
        const fast = FAST_KEYS.includes(key) ? storage.getItemSync(KEY_PREFIX + key + '.sync') : null;
        const raw = fast ?? (await storage.getItem(KEY_PREFIX + key));
        if (raw !== null) (loadedData as Record<string, unknown>)[key] = JSON.parse(raw);
      } catch (e) {
        console.error(`Failed to load ${key}`, e);
      }
    }),
  );
  // A finished workout that was already saved to history must not reappear
  // as in-progress (possible if the app closed mid-finish).
  if (loadedData.active && loadedData.workouts?.[loadedData.active.id]) loadedData.active = null;
  state = {
    ...base,
    ...loadedData,
    settings: { ...base.settings, ...(loadedData.settings ?? {}) },
    sync: { ...base.sync, ...(loadedData.sync ?? {}) },
  };
  loaded = true;
  for (const l of listeners) l();
}

/** For tests / reset: replace everything and persist. */
export function replaceState(next: AppData): void {
  update(() => next);
}

export function useAppState<T>(selector: (d: AppData) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(state),
  );
}
