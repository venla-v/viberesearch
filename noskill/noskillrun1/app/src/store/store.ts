import { create } from 'zustand';
import { BUILT_IN_EXERCISES, validateCustomExerciseName } from '../core/exercises';
import { newId } from '../core/id';
import { generateSampleData } from '../core/sampleData';
import { SETTINGS_ID, type SyncData } from '../core/sync';
import type {
  BodyweightEntry,
  Exercise,
  MuscleGroup,
  Settings,
  SyncMeta,
  WeightUnit,
  Workout,
  WorkoutTemplate,
} from '../core/types';
import * as W from '../core/workout';
import { clearAll, loadSlice, saveSlice } from './storage';

export interface Account {
  token: string;
  userId: string;
  email: string;
  hasPassword: boolean;
  providers: string[];
}

export type SyncStatus = 'idle' | 'syncing' | 'error' | 'offline';

export interface SyncState {
  cursor: number;
  lastSyncAt: number | null;
  status: SyncStatus;
  error?: string | null;
}

export interface DataState {
  customExercises: Exercise[];
  templates: WorkoutTemplate[];
  /** Finished workouts (history). */
  workouts: Workout[];
  /** The workout in progress, if any (FR-13). */
  active: Workout | null;
  bodyweights: BodyweightEntry[];
  settings: Settings;
  account: Account | null;
  sync: SyncState;
}

export interface AppState extends DataState {
  hydrated: boolean;
}

export const defaultSettings = (): Settings => ({ id: SETTINGS_ID, unit: 'kg', restTimerSec: 90, updatedAt: 0 });
const defaultSync = (): SyncState => ({ cursor: 0, lastSyncAt: null, status: 'idle', error: null });

const initialData = (): DataState => ({
  customExercises: [],
  templates: [],
  workouts: [],
  active: null,
  bodyweights: [],
  settings: defaultSettings(),
  account: null,
  sync: defaultSync(),
});

export const useStore = create<AppState>(() => ({ ...initialData(), hydrated: false }));

const get = () => useStore.getState();
const set = (patch: Partial<AppState>) => useStore.setState(patch);
const ctx = (): W.Ctx => ({ now: Date.now(), newId });

// ---------- persistence ----------

const PERSISTED: Array<keyof DataState> = [
  'customExercises',
  'templates',
  'workouts',
  'active',
  'bodyweights',
  'settings',
  'account',
  'sync',
];

let persisting = false;

export async function hydrate(): Promise<void> {
  if (get().hydrated) return;
  const loaded: Partial<DataState> = {};
  await Promise.all(
    PERSISTED.map(async (k) => {
      const v = await loadSlice(k);
      if (v !== undefined) (loaded as Record<string, unknown>)[k] = v;
    }),
  );
  set({
    ...initialData(),
    ...loaded,
    settings: { ...defaultSettings(), ...(loaded.settings ?? {}) },
    sync: { ...defaultSync(), ...(loaded.sync ?? {}), status: 'idle' },
    hydrated: true,
  });
  if (!persisting) {
    persisting = true;
    // Write each slice as soon as it changes (NFR-13: nothing lost on crash/close).
    useStore.subscribe((state, prev) => {
      if (!state.hydrated) return;
      for (const k of PERSISTED) {
        if (state[k] !== prev[k]) {
          // Status/error are transient; persist the rest of the sync state.
          void saveSlice(k, k === 'sync' ? { ...state.sync, status: 'idle', error: null } : state[k]);
        }
      }
    });
  }
}

/** Remove all local data (used on sign-out, account deletion and "delete local data"). */
export async function resetLocalData(): Promise<void> {
  set({ ...initialData(), hydrated: true });
  await clearAll();
}

// ---------- selectors ----------

export function allExercises(s: Pick<DataState, 'customExercises'>): Exercise[] {
  return [...BUILT_IN_EXERCISES, ...s.customExercises.filter((e) => !e.deletedAt)];
}

let exerciseCache: { src: Exercise[]; map: Map<string, Exercise> } | null = null;
export function exerciseMap(s: Pick<DataState, 'customExercises'>): Map<string, Exercise> {
  if (exerciseCache?.src === s.customExercises) return exerciseCache.map;
  const map = new Map<string, Exercise>();
  for (const e of BUILT_IN_EXERCISES) map.set(e.id, e);
  // include deleted custom exercises so old history still shows their names
  for (const e of s.customExercises) map.set(e.id, e);
  exerciseCache = { src: s.customExercises, map };
  return map;
}

export function exerciseName(s: Pick<DataState, 'customExercises'>, id: string): string {
  return exerciseMap(s).get(id)?.name ?? 'Unknown exercise';
}

export const liveTemplates = (s: DataState) =>
  s.templates.filter((t) => !t.deletedAt).sort((a, b) => a.name.localeCompare(b.name));

// ---------- helpers ----------

/** Soft-delete (tombstone) a record that the server knows about; drop it otherwise. */
function removeRecord<T extends SyncMeta>(list: T[], id: string, now: number): T[] {
  return list.flatMap((r) => {
    if (r.id !== id) return [r];
    if (r.syncedAt === undefined) return [];
    return [{ ...r, deletedAt: now, updatedAt: now }];
  });
}

function replace<T extends { id: string }>(list: T[], item: T): T[] {
  return list.map((x) => (x.id === item.id ? item : x));
}

// ---------- actions ----------

export const actions = {
  // Exercises (FR-2)
  addCustomExercise(name: string, muscleGroup: MuscleGroup): Exercise {
    const valid = validateCustomExerciseName(allExercises(get()), name);
    const now = Date.now();
    const e: Exercise = { id: newId(), name: valid, muscleGroup, builtIn: false, updatedAt: now };
    set({ customExercises: [...get().customExercises, e] });
    return e;
  },

  // Templates (FR-3 … FR-6)
  createTemplate(name: string): WorkoutTemplate {
    const t = W.createTemplate(ctx(), name);
    set({ templates: [...get().templates, t] });
    return t;
  },
  updateTemplate(id: string, fn: (t: WorkoutTemplate, c: W.Ctx) => WorkoutTemplate) {
    const t = get().templates.find((x) => x.id === id);
    if (!t) return;
    const next = fn(t, ctx());
    if (next !== t) set({ templates: replace(get().templates, next) });
  },
  duplicateTemplate(id: string): WorkoutTemplate | undefined {
    const t = get().templates.find((x) => x.id === id);
    if (!t) return;
    const names = liveTemplates(get()).map((x) => x.name);
    const copy = W.duplicateTemplate(t, ctx(), names);
    set({ templates: [...get().templates, copy] });
    return copy;
  },
  /** TR-10: past workouts keep their data; only the template is removed. */
  deleteTemplate(id: string) {
    set({ templates: removeRecord(get().templates, id, Date.now()) });
  },
  restoreTemplate(t: WorkoutTemplate) {
    const now = Date.now();
    const others = get().templates.filter((x) => x.id !== t.id);
    set({ templates: [...others, { ...t, deletedAt: null, updatedAt: now }] });
  },

  // Active workout (FR-7 … FR-13)
  startWorkout(templateId?: string): Workout {
    const s = get();
    if (s.active) return s.active;
    const t = templateId ? s.templates.find((x) => x.id === templateId && !x.deletedAt) : undefined;
    const w = t ? W.startWorkoutFromTemplate(ctx(), t, s.workouts) : W.startEmptyWorkout(ctx());
    set({ active: w });
    return w;
  },
  updateActive(fn: (w: Workout, c: W.Ctx) => Workout) {
    const a = get().active;
    if (!a) return;
    const next = fn(a, ctx());
    if (next !== a) set({ active: next });
  },
  /** FR-12: saves to history. Returns the finished workout. */
  finishActive(): Workout | null {
    const a = get().active;
    if (!a) return null;
    const done = W.finishWorkout(a, ctx());
    set({ active: null, workouts: [...get().workouts, done] });
    return done;
  },
  discardActive(): Workout | null {
    const a = get().active;
    set({ active: null });
    return a;
  },
  /** Undo for discard (NFR-5). */
  restoreActive(w: Workout) {
    if (!get().active) set({ active: w });
  },
  /** FR-14 */
  saveWorkoutAsTemplate(w: Workout, name: string): WorkoutTemplate {
    const t = W.templateFromWorkout(w, ctx(), name);
    set({ templates: [...get().templates, t] });
    return t;
  },

  // History (FR-21)
  updateWorkout(id: string, fn: (w: Workout, c: W.Ctx) => Workout) {
    const w = get().workouts.find((x) => x.id === id);
    if (!w) return;
    const next = fn(w, ctx());
    if (next !== w) set({ workouts: replace(get().workouts, next) });
  },
  deleteWorkout(id: string): Workout | undefined {
    const w = get().workouts.find((x) => x.id === id);
    set({ workouts: removeRecord(get().workouts, id, Date.now()) });
    return w;
  },
  restoreWorkout(w: Workout) {
    const others = get().workouts.filter((x) => x.id !== w.id);
    set({ workouts: [...others, { ...w, deletedAt: null, updatedAt: Date.now() }] });
  },

  // Bodyweight (FR-26)
  addBodyweight(date: string, weightKg: number) {
    if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 700) throw new Error('Enter a valid weight');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Enter a date as YYYY-MM-DD');
    const now = Date.now();
    const list = get().bodyweights;
    const existing = list.find((b) => b.date === date && !b.deletedAt);
    if (existing) {
      set({ bodyweights: replace(list, { ...existing, weight: weightKg, updatedAt: now }) });
    } else {
      set({ bodyweights: [...list, { id: newId(), date, weight: weightKg, updatedAt: now }] });
    }
  },
  deleteBodyweight(id: string) {
    set({ bodyweights: removeRecord(get().bodyweights, id, Date.now()) });
  },

  // Settings (FR-33)
  setUnit(unit: WeightUnit) {
    set({ settings: { ...get().settings, unit, updatedAt: Date.now() } });
  },
  setRestTimer(sec: number) {
    set({ settings: { ...get().settings, restTimerSec: Math.max(0, Math.round(sec)), updatedAt: Date.now() } });
  },

  /** Development helper: add 12 weeks of sample workouts and bodyweight entries. */
  addSampleData() {
    const { workouts, bodyweights } = generateSampleData(Date.now(), newId);
    set({ workouts: [...get().workouts, ...workouts], bodyweights: [...get().bodyweights, ...bodyweights] });
  },

  // Sync plumbing
  getSyncData(): SyncData {
    const s = get();
    return {
      exercises: s.customExercises,
      templates: s.templates,
      workouts: s.workouts,
      bodyweights: s.bodyweights,
      settings: s.settings,
    };
  },
  setSyncData(d: SyncData) {
    set({
      customExercises: d.exercises,
      templates: d.templates,
      workouts: d.workouts.filter((w) => w.endedAt != null),
      bodyweights: d.bodyweights,
      settings: d.settings,
    });
  },
  setSync(patch: Partial<SyncState>) {
    set({ sync: { ...get().sync, ...patch } });
  },
  setAccount(account: Account | null) {
    set({ account });
  },
};
