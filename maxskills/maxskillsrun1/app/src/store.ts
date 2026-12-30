import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Data, Session } from './types';

export type Account = { email: string; token: string; cursor: number; lastPush: number; lastSyncAt?: number };
export type AppState = { data: Data; active: Session | null; account: Account | null };
export type Kind = 'exercises' | 'templates' | 'sessions' | 'bodyweights';

const KEY = 'workout-app/v1';
export const emptyData = (): Data => ({
  exercises: [], templates: [], sessions: [], bodyweights: [],
  settings: { id: 'settings', updatedAt: 0, unit: 'kg' },
});

let state: AppState = { data: emptyData(), active: null, account: null };
let loaded = false;
const listeners = new Set<() => void>();

export const getState = () => state;

// shortcut: the whole state is one JSON blob written on every change; fine for years of logs, move to SQLite if it grows past a few MB.
export function setState(fn: (s: AppState) => AppState) {
  state = fn(state);
  listeners.forEach((l) => l());
  // NFR-13: persist immediately so nothing is lost if the app is killed mid-workout.
  AsyncStorage.setItem(KEY, JSON.stringify(state)).catch((e) => console.error('save failed', e));
}

export async function loadState() {
  const raw = await AsyncStorage.getItem(KEY);
  if (raw) {
    const saved = JSON.parse(raw) as AppState;
    state = { ...state, ...saved, data: { ...emptyData(), ...saved.data } };
  }
  loaded = true;
  listeners.forEach((l) => l());
}

export const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useStore<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}
export const useLoaded = () => useSyncExternalStore(subscribe, () => loaded);

/** Insert or replace a record, stamping updatedAt so it syncs. */
export function upsert<K extends Kind>(kind: K, record: Data[K][number]) {
  const rec = { ...record, updatedAt: Date.now() };
  setState((s) => {
    const list = s.data[kind] as Data[K][number][];
    const exists = list.some((r) => r.id === rec.id);
    return { ...s, data: { ...s.data, [kind]: exists ? list.map((r) => (r.id === rec.id ? rec : r)) : [...list, rec] } };
  });
}

/** Delete as a tombstone so the deletion reaches other devices. */
export function remove(kind: Kind, id: string) {
  setState((s) => ({
    ...s,
    data: { ...s.data, [kind]: (s.data[kind] as { id: string }[]).map((r) => (r.id === id ? { ...r, deleted: true, updatedAt: Date.now() } : r)) },
  }));
}

export const setActive = (active: Session | null) => setState((s) => ({ ...s, active }));
export const setUnit = (unit: 'kg' | 'lb') =>
  setState((s) => ({ ...s, data: { ...s.data, settings: { ...s.data.settings, unit, updatedAt: Date.now() } } }));

export const wipeLocal = () => setState(() => ({ data: emptyData(), active: null, account: null }));

/** Selector helper: drop tombstones. */
export const live = <T extends { deleted?: boolean }>(xs: T[]) => xs.filter((x) => !x.deleted);
