/**
 * App state: the local database (TR-3). Everything is kept in memory and written to
 * device storage (AsyncStorage: SQLite/files on native, localStorage on web) on every
 * change, collection by collection, so a crash or closed app loses nothing (NFR-13, FR-13).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMemo } from 'react';
import { create } from 'zustand';
import { BUILT_IN_EXERCISES } from '../core/library';
import { dirtyKey, emptyCollections, type Collections, type DirtySet } from '../core/sync';
import {
  DEFAULT_SETTINGS,
  SETTINGS_ID,
  type BodyweightEntry,
  type CollectionName,
  type Exercise,
  type Settings,
  type SyncMeta,
  type WorkoutSession,
  type WorkoutTemplate,
} from '../core/types';
import { createEmptyWorkout, createWorkoutFromTemplate, finishWorkout } from '../core/workout';
import { newId } from '../core/ids';

export interface SyncMetaState {
  cursor: number;
  lastSyncAt: number | null;
}

export interface SyncStatus {
  state: 'idle' | 'syncing' | 'error';
  error?: string;
  conflictCopies?: number;
  sessionExpired?: boolean;
}

export interface State {
  hydrated: boolean;
  collections: Collections;
  active: WorkoutSession | null;
  dirty: DirtySet;
  syncMeta: SyncMetaState;
  account: { email: string } | null;
  syncStatus: SyncStatus;

  put<C extends CollectionName>(c: C, rec: Collections[C][string]): void;
  remove(c: CollectionName, id: string): void;
  updateSettings(patch: Partial<Omit<Settings, 'id' | 'updatedAt'>>): void;

  startWorkout(template?: WorkoutTemplate): WorkoutSession;
  updateActive(fn: (w: WorkoutSession, now: number) => WorkoutSession): void;
  finishActive(): WorkoutSession | null;
  discardActive(): void;
  updateWorkout(id: string, fn: (w: WorkoutSession, now: number) => WorkoutSession): void;

  addBodyweight(date: string, weightKg: number): void;
  eraseLocalData(): void;
}

const initialSync: SyncMetaState = { cursor: 0, lastSyncAt: null };

export const useStore = create<State>()((set, get) => ({
  hydrated: false,
  collections: emptyCollections(),
  active: null,
  dirty: {},
  syncMeta: initialSync,
  account: null,
  syncStatus: { state: 'idle' },

  put(c, rec) {
    set((s) => ({
      collections: { ...s.collections, [c]: { ...s.collections[c], [rec.id]: rec } },
      dirty: { ...s.dirty, [dirtyKey(c, rec.id)]: true },
    }));
  },

  remove(c, id) {
    const existing = (get().collections[c] as Record<string, SyncMeta>)[id];
    if (!existing) return;
    const now = Date.now();
    get().put(c, { ...existing, deletedAt: now, updatedAt: now } as never);
  },

  updateSettings(patch) {
    const cur = get().collections.settings[SETTINGS_ID] ?? DEFAULT_SETTINGS;
    get().put('settings', { ...cur, ...patch, id: SETTINGS_ID, updatedAt: Date.now() });
  },

  startWorkout(template) {
    const now = Date.now();
    const history = Object.values(get().collections.workouts);
    const w = template ? createWorkoutFromTemplate(template, history, now) : createEmptyWorkout(now);
    set({ active: w });
    return w;
  },

  updateActive(fn) {
    const a = get().active;
    if (a) set({ active: fn(a, Date.now()) });
  },

  finishActive() {
    const a = get().active;
    if (!a) return null;
    const done = finishWorkout(a, Date.now());
    get().put('workouts', done);
    set({ active: null });
    return done;
  },

  discardActive() {
    set({ active: null });
  },

  updateWorkout(id, fn) {
    const w = get().collections.workouts[id];
    if (w) get().put('workouts', fn(w, Date.now()));
  },

  addBodyweight(date, weightKg) {
    // One entry per date: logging again on the same date replaces the value.
    const existing = Object.values(get().collections.bodyweights).find((b) => b.date === date && !b.deletedAt);
    const entry: BodyweightEntry = {
      id: existing?.id ?? newId(),
      updatedAt: Date.now(),
      deletedAt: null,
      date,
      weightKg,
    };
    get().put('bodyweights', entry);
  },

  eraseLocalData() {
    set({
      collections: { ...emptyCollections(), settings: { [SETTINGS_ID]: { ...DEFAULT_SETTINGS, updatedAt: Date.now() } } },
      active: null,
      dirty: {},
      syncMeta: initialSync,
      account: null,
      syncStatus: { state: 'idle' },
    });
  },
}));

// ---------- persistence ----------

const PREFIX = 'liftlog.v1.';
type Persisted = { key: string; get: (s: State) => unknown; apply: (v: unknown) => Partial<State> | ((s: State) => Partial<State>) };

const COLLECTION_KEYS: CollectionName[] = ['exercises', 'templates', 'workouts', 'bodyweights', 'settings'];

const PERSISTED: Persisted[] = [
  ...COLLECTION_KEYS.map(
    (c): Persisted => ({
      key: `col.${c}`,
      get: (s) => s.collections[c],
      apply: (v) => (s: State) => ({ collections: { ...s.collections, [c]: v } }),
    }),
  ),
  { key: 'active', get: (s) => s.active, apply: (v) => ({ active: v as WorkoutSession | null }) },
  { key: 'dirty', get: (s) => s.dirty, apply: (v) => ({ dirty: v as DirtySet }) },
  { key: 'syncMeta', get: (s) => s.syncMeta, apply: (v) => ({ syncMeta: v as SyncMetaState }) },
  { key: 'account', get: (s) => s.account, apply: (v) => ({ account: v as State['account'] }) },
];

let persistenceStarted = false;

export async function hydrate(): Promise<void> {
  try {
    const pairs = await AsyncStorage.multiGet(PERSISTED.map((p) => PREFIX + p.key));
    pairs.forEach(([, raw], i) => {
      if (raw == null) return;
      try {
        useStore.setState(PERSISTED[i].apply(JSON.parse(raw)) as never);
      } catch (e) {
        console.error('[store] could not read', PERSISTED[i].key, e);
      }
    });
  } catch (e) {
    console.error('[store] hydrate failed', e);
  }
  if (!useStore.getState().collections.settings[SETTINGS_ID]) {
    useStore.setState((s) => ({
      collections: { ...s.collections, settings: { [SETTINGS_ID]: DEFAULT_SETTINGS } },
    }));
  }
  startPersistence();
  useStore.setState({ hydrated: true });
}

function startPersistence() {
  if (persistenceStarted) return;
  persistenceStarted = true;
  useStore.subscribe((s, prev) => {
    for (const p of PERSISTED) {
      const v = p.get(s);
      if (v !== p.get(prev)) {
        AsyncStorage.setItem(PREFIX + p.key, JSON.stringify(v)).catch((e) =>
          console.error('[store] write failed', p.key, e),
        );
      }
    }
  });
}

// ---------- selectors ----------

export function useSettings(): Settings {
  return useStore((s) => s.collections.settings[SETTINGS_ID] ?? DEFAULT_SETTINGS);
}

const live = <T extends SyncMeta>(rec: Record<string, T>) => Object.values(rec).filter((r) => !r.deletedAt);

/** Library for picking (built-in + custom, not deleted) and a lookup that also resolves deleted ones. */
export function useExercises(): { list: Exercise[]; byId: Map<string, Exercise> } {
  const custom = useStore((s) => s.collections.exercises);
  return useMemo(() => {
    const byId = new Map<string, Exercise>();
    for (const e of BUILT_IN_EXERCISES) byId.set(e.id, e);
    for (const e of Object.values(custom)) byId.set(e.id, e);
    return { list: [...BUILT_IN_EXERCISES, ...live(custom)], byId };
  }, [custom]);
}

export function useTemplates(): WorkoutTemplate[] {
  const t = useStore((s) => s.collections.templates);
  return useMemo(() => live(t).sort((a, b) => a.name.localeCompare(b.name)), [t]);
}

export function useWorkouts(): WorkoutSession[] {
  const w = useStore((s) => s.collections.workouts);
  return useMemo(() => Object.values(w), [w]);
}

export function useBodyweights(): BodyweightEntry[] {
  const b = useStore((s) => s.collections.bodyweights);
  return useMemo(() => live(b).sort((x, y) => y.date.localeCompare(x.date)), [b]);
}

export function exerciseName(byId: Map<string, Exercise>, id: string): string {
  return byId.get(id)?.name ?? '?';
}
