import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMemo } from 'react';
import { create } from 'zustand';
import { BUILT_IN_EXERCISES } from '../core/exerciseLibrary';
import { newId } from '../core/ids';
import {
  DEFAULT_SETTINGS,
  type BodyweightEntry,
  type Exercise,
  type ID,
  type MuscleGroup,
  type Settings,
  type SyncedRecord,
  type WorkoutSession,
  type WorkoutTemplate,
} from '../core/types';

/**
 * App state. The device is the source of truth (offline-first, FR-31, NFR-12):
 * every slice is written to local storage as soon as it changes, so nothing is
 * lost if the app is closed or crashes mid-workout (FR-13, NFR-13).
 */

export interface AuthState {
  token: string | null;
  email: string | null;
  provider: string | null;
  /** Server sync cursor (highest server sequence seen). */
  cursor: number;
  /** Local time of the last successful push; records changed after it are pushed next. */
  lastPushAt: number;
  lastSyncAt: number | null;
  conflicts: number;
  sessionExpired: boolean;
}

export type SyncStatus = 'idle' | 'syncing' | 'error' | 'offline';

export interface AppState {
  hydrated: boolean;
  customExercises: Exercise[];
  templates: WorkoutTemplate[];
  sessions: WorkoutSession[];
  active: WorkoutSession | null;
  bodyweight: BodyweightEntry[];
  settings: Settings;
  auth: AuthState;
  sync: { status: SyncStatus; error?: string };
  /** A write to device storage failed; shown to the user. */
  storageError: boolean;
  /** Loading stored data failed; shown with a retry option. */
  loadError: string | null;
}

export const SIGNED_OUT: AuthState = {
  token: null,
  email: null,
  provider: null,
  cursor: 0,
  lastPushAt: 0,
  lastSyncAt: null,
  conflicts: 0,
  sessionExpired: false,
};

/** Small slices are stored as one value each; workouts are stored one record per key (see below). */
const PERSISTED = ['customExercises', 'templates', 'active', 'bodyweight', 'settings', 'auth'] as const;
type PersistedKey = (typeof PERSISTED)[number];
const PREFIX = 'workoutapp:v1:';
const storageKey = (k: PersistedKey | 'sessions') => `${PREFIX}${k}`;
const SESSION_INDEX = `${PREFIX}sessionIndex`;
const sessionKey = (id: string) => `${PREFIX}session:${id}`;

const initial: Omit<AppState, 'hydrated' | 'sync' | 'storageError' | 'loadError'> = {
  customExercises: [],
  templates: [],
  sessions: [],
  active: null,
  bodyweight: [],
  settings: DEFAULT_SETTINGS,
  auth: SIGNED_OUT,
};

export const useStore = create<AppState>(() => ({
  ...initial,
  hydrated: false,
  sync: { status: 'idle' },
  storageError: false,
  loadError: null,
}));

let persisting = false;

function reportSaveError(what: string, e: unknown) {
  console.error('Save failed', what, e);
  useStore.setState({ storageError: true });
}

/** Parses a stored value; an unreadable value is kept under a backup key instead of being overwritten. */
async function parseStored(key: string, value: string | null): Promise<unknown> {
  if (value == null) return undefined;
  try {
    return JSON.parse(value);
  } catch (e) {
    console.warn('Could not read stored value', key, e);
    await AsyncStorage.setItem(`${key}:corrupt:${Date.now()}`, value).catch(() => {});
    return undefined;
  }
}

/**
 * Workouts are stored one per key plus an index of ids, so that every write is
 * small and no single stored value grows with years of history (platform
 * storage rows have size limits, e.g. ~2 MB per row on Android).
 */
async function loadSessions(): Promise<WorkoutSession[]> {
  const index = (await parseStored(SESSION_INDEX, await AsyncStorage.getItem(SESSION_INDEX))) as string[] | undefined;
  if (!index) {
    // Older single-value format, if present: migrate it to one key per workout before
    // anything else is written (the old value is removed only after all records are saved).
    const legacy = (await parseStored(storageKey('sessions'), await AsyncStorage.getItem(storageKey('sessions')))) as
      | WorkoutSession[]
      | undefined;
    if (legacy?.length) await saveSessionChanges(legacy, []);
    return legacy ?? [];
  }
  const out: WorkoutSession[] = [];
  const pairs = await AsyncStorage.multiGet(index.map(sessionKey));
  for (const [key, value] of pairs) {
    const v = (await parseStored(key, value)) as WorkoutSession | undefined;
    if (v) out.push(v);
  }
  return out;
}

async function saveSessionChanges(next: WorkoutSession[], prev: WorkoutSession[]) {
  const before = new Map(prev.map((x) => [x.id, x]));
  const changed: [string, string][] = [];
  for (const sess of next) if (before.get(sess.id) !== sess) changed.push([sessionKey(sess.id), JSON.stringify(sess)]);
  const nextIds = new Set(next.map((x) => x.id));
  const removed = prev.filter((x) => !nextIds.has(x.id)).map((x) => sessionKey(x.id));
  if (changed.length) await AsyncStorage.multiSet(changed);
  // Write the index after the records so it never points at a missing record.
  if (changed.length || removed.length) await AsyncStorage.setItem(SESSION_INDEX, JSON.stringify(next.map((x) => x.id)));
  if (removed.length) await AsyncStorage.multiRemove(removed);
  await AsyncStorage.removeItem(storageKey('sessions'));
}

/** Loads persisted state, then starts writing every change back to storage. */
export async function hydrate(): Promise<void> {
  if (useStore.getState().hydrated) return;
  try {
    const loaded: Partial<AppState> = {};
    const pairs = await AsyncStorage.multiGet(PERSISTED.map(storageKey));
    for (let i = 0; i < pairs.length; i++) {
      const v = await parseStored(pairs[i][0], pairs[i][1]);
      if (v !== undefined) (loaded as Record<string, unknown>)[PERSISTED[i]] = v;
    }
    loaded.sessions = await loadSessions();
    if (loaded.settings) loaded.settings = { ...DEFAULT_SETTINGS, ...loaded.settings };
    if (loaded.auth) loaded.auth = { ...SIGNED_OUT, ...loaded.auth };
    for (const list of [loaded.customExercises, loaded.templates, loaded.sessions, loaded.bodyweight]) {
      for (const r of list ?? []) noteTimestamp(r.updatedAt);
    }
    if (loaded.settings) noteTimestamp(loaded.settings.updatedAt);
    useStore.setState({ ...loaded, hydrated: true, loadError: null });
  } catch (e) {
    useStore.setState({ loadError: e instanceof Error ? e.message : String(e) });
    throw e;
  }
  if (!persisting) {
    persisting = true;
    useStore.subscribe((state, prev) => {
      for (const k of PERSISTED) {
        if (state[k] !== prev[k]) {
          AsyncStorage.setItem(storageKey(k), JSON.stringify(state[k])).catch((e) => reportSaveError(k, e));
        }
      }
      if (state.sessions !== prev.sessions) {
        saveSessionChanges(state.sessions, prev.sessions).catch((e) => reportSaveError('sessions', e));
      }
    });
  }
}

// ---------- helpers ----------

/**
 * Timestamp for a local change. Strictly increasing per record, and always newer
 * than the last sync push, so an edit is never skipped by sync even if the
 * device clock was set backwards.
 */
let clockFloor = 0;

/** Records a timestamp seen in stored or synced data, so later local stamps are newer. */
export function noteTimestamp(t: number) {
  if (Number.isFinite(t) && t > clockFloor) clockFloor = t;
}

export function stamp(prev?: { updatedAt: number }): number {
  const t = Math.max(Date.now(), (prev?.updatedAt ?? 0) + 1, useStore.getState().auth.lastPushAt + 1, clockFloor + 1);
  clockFloor = t;
  return t;
}

/** Deletion keeps only a tombstone (no personal data) so the delete can sync. */
function tombstone<T extends SyncedRecord>(r: T): T {
  return { id: r.id, updatedAt: stamp(r), deleted: true } as T;
}

function upsert<T extends SyncedRecord>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id);
  if (i < 0) return [...list, item];
  const copy = list.slice();
  copy[i] = item;
  return copy;
}

const get = () => useStore.getState();
const set = useStore.setState;

// ---------- exercises ----------

let exerciseCache: { custom: Exercise[]; all: Exercise[]; byId: Map<ID, Exercise> } | null = null;
export function allExercises(custom: Exercise[] = get().customExercises) {
  if (!exerciseCache || exerciseCache.custom !== custom) {
    const all = [...BUILT_IN_EXERCISES, ...custom.filter((e) => !e.deleted)];
    exerciseCache = { custom, all, byId: new Map(all.map((e) => [e.id, e])) };
  }
  return exerciseCache;
}

export function useExercises() {
  const custom = useStore((s) => s.customExercises);
  return useMemo(() => allExercises(custom), [custom]);
}

export function addCustomExercise(name: string, muscleGroup: MuscleGroup, equipment?: string): Exercise {
  const ex: Exercise = {
    id: `c-${newId()}`,
    name: name.trim(),
    muscleGroup,
    equipment: equipment?.trim() || undefined,
    builtIn: false,
    updatedAt: stamp(),
  };
  set((s) => ({ customExercises: [...s.customExercises, ex] }));
  return ex;
}

// ---------- templates ----------

export function saveTemplate(t: WorkoutTemplate) {
  const prev = get().templates.find((x) => x.id === t.id);
  set((s) => ({ templates: upsert(s.templates, { ...t, updatedAt: stamp(prev) }) }));
}

export function deleteTemplate(id: ID) {
  const t = get().templates.find((x) => x.id === id);
  if (t) set((s) => ({ templates: upsert(s.templates, tombstone(t)) }));
}

export function useTemplates() {
  const templates = useStore((s) => s.templates);
  return useMemo(
    () => templates.filter((t) => !t.deleted).sort((a, b) => a.name.localeCompare(b.name)),
    [templates],
  );
}

// ---------- active workout ----------

export function setActive(session: WorkoutSession | null) {
  set({ active: session });
}

/** Applies a pure update to the active workout. */
export function updateActive(fn: (s: WorkoutSession) => WorkoutSession) {
  const a = get().active;
  if (a) set({ active: fn(a) });
}

export function commitFinishedSession(session: WorkoutSession) {
  set((s) => ({ sessions: upsert(s.sessions, { ...session, updatedAt: stamp(session) }), active: null }));
}

// ---------- history ----------

export function updateSession(fn: (s: WorkoutSession) => WorkoutSession, id: ID) {
  const cur = get().sessions.find((x) => x.id === id);
  if (!cur || cur.deleted) return;
  const next = fn(cur);
  set((s) => ({ sessions: upsert(s.sessions, { ...next, updatedAt: stamp(cur) }) }));
}

export function deleteSession(id: ID) {
  const cur = get().sessions.find((x) => x.id === id);
  if (cur) set((s) => ({ sessions: upsert(s.sessions, tombstone(cur)) }));
}

// ---------- bodyweight ----------

export function logBodyweight(date: string, weightKg: number) {
  const existing = get().bodyweight.find((b) => !b.deleted && b.date === date);
  const entry: BodyweightEntry = existing
    ? { ...existing, weightKg, updatedAt: stamp(existing) }
    : { id: newId(), date, weightKg, updatedAt: stamp() };
  set((s) => ({ bodyweight: upsert(s.bodyweight, entry) }));
}

export function deleteBodyweight(id: ID) {
  const cur = get().bodyweight.find((x) => x.id === id);
  if (cur) set((s) => ({ bodyweight: upsert(s.bodyweight, tombstone(cur)) }));
}

// ---------- settings ----------

export function updateSettings(patch: Partial<Omit<Settings, 'id' | 'updatedAt'>>) {
  set((s) => ({ settings: { ...s.settings, ...patch, updatedAt: stamp(s.settings) } }));
}

// ---------- device data ----------

/** Incremented whenever local data is wiped, so in-flight syncs can tell their result is stale. */
let dataGeneration = 0;
export const getDataGeneration = () => dataGeneration;

/** Removes every piece of user data from this device (and signs out locally). */
export function clearLocalData() {
  dataGeneration++;
  set({ ...initial, auth: SIGNED_OUT, sync: { status: 'idle' } });
}
