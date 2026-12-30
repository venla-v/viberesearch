import AsyncStorage from '@react-native-async-storage/async-storage';
import { emptyData, type DataState } from '@/core/data';
import type { Workout } from '@/core/types';

/**
 * Local database on top of AsyncStorage (localStorage on web, SQLite/files on native).
 * Each collection is its own key, and finished workouts are split by year, so a single
 * write stays small even with years of history (Android limits one entry to ~2 MB).
 * The active workout has its own key and is written on every change (FR-13, NFR-13).
 */
const P = 'gymlog:v1:';
const K = {
  active: `${P}active`,
  rest: `${P}rest`,
  account: `${P}account`,
  meta: `${P}meta`,
  coll: (c: string) => `${P}c:${c}`,
  workoutsYear: (y: number) => `${P}c:workouts:${y}`,
};

export interface Persisted {
  data: DataState;
  activeWorkout: Workout | null;
  restTimer: { endsAt: number; total: number } | null;
}

export async function loadPersisted(): Promise<Persisted> {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(P));
  const entries = await AsyncStorage.multiGet(keys);
  const get = (k: string) => {
    const v = entries.find(([key]) => key === k)?.[1];
    return v ? JSON.parse(v) : undefined;
  };
  const data = emptyData();
  const meta = get(K.meta);
  if (meta) {
    data.meta = meta.meta ?? {};
    data.lastRev = meta.lastRev ?? 0;
    data.ownerId = meta.ownerId;
  }
  for (const c of ['exercises', 'templates', 'bodyweights'] as const) data[c] = get(K.coll(c)) ?? {};
  const settings = get(K.coll('settings'));
  if (settings) data.settings = { settings: { ...data.settings.settings, ...settings } };
  for (const [k, v] of entries) {
    if (k.startsWith(`${P}c:workouts:`) && v) Object.assign(data.workouts, JSON.parse(v));
  }
  return { data, activeWorkout: get(K.active) ?? null, restTimer: get(K.rest) ?? null };
}

const yearOf = (w: Workout) => new Date(w.startedAt).getFullYear();

function byYear(workouts: Record<string, Workout>) {
  const out = new Map<number, Record<string, Workout>>();
  for (const w of Object.values(workouts)) {
    const y = yearOf(w);
    if (!out.has(y)) out.set(y, {});
    out.get(y)![w.id] = w;
  }
  return out;
}

// Writes are chained so they land in order even though AsyncStorage is async.
let queue: Promise<unknown> = Promise.resolve();
const enqueue = (fn: () => Promise<unknown>) => {
  queue = queue.then(fn).catch((e) => console.error('[storage] write failed', e));
  return queue;
};

export function saveChanges(next: Persisted, prev: Persisted) {
  return enqueue(async () => {
    const sets: [string, string][] = [];
    const removes: string[] = [];
    if (next.activeWorkout !== prev.activeWorkout) {
      if (next.activeWorkout) sets.push([K.active, JSON.stringify(next.activeWorkout)]);
      else removes.push(K.active);
    }
    if (next.restTimer !== prev.restTimer) {
      if (next.restTimer) sets.push([K.rest, JSON.stringify(next.restTimer)]);
      else removes.push(K.rest);
    }
    const d = next.data;
    const p = prev.data;
    if (d.meta !== p.meta || d.lastRev !== p.lastRev || d.ownerId !== p.ownerId) {
      sets.push([K.meta, JSON.stringify({ meta: d.meta, lastRev: d.lastRev, ownerId: d.ownerId })]);
    }
    for (const c of ['exercises', 'templates', 'bodyweights'] as const) {
      if (d[c] !== p[c]) sets.push([K.coll(c), JSON.stringify(d[c])]);
    }
    if (d.settings !== p.settings) sets.push([K.coll('settings'), JSON.stringify(d.settings.settings)]);
    if (d.workouts !== p.workouts) {
      const nextYears = byYear(d.workouts);
      const prevYears = byYear(p.workouts);
      for (const [y, recs] of nextYears) {
        const old = prevYears.get(y);
        const changed = !old || Object.keys(old).length !== Object.keys(recs).length
          || Object.entries(recs).some(([id, w]) => old[id] !== w);
        if (changed) sets.push([K.workoutsYear(y), JSON.stringify(recs)]);
      }
      for (const y of prevYears.keys()) if (!nextYears.has(y)) removes.push(K.workoutsYear(y));
    }
    if (sets.length) await AsyncStorage.multiSet(sets);
    if (removes.length) await AsyncStorage.multiRemove(removes);
  });
}

export const flushWrites = () => queue;

export async function clearAll() {
  await flushWrites();
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(P));
  await AsyncStorage.multiRemove(keys);
}
