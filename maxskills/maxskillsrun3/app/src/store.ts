import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { BUILT_IN } from './core/library';
import { applyChanges, localChanges } from './core/sync';
import type { BodyweightEntry, DataState, Exercise, MuscleGroup, Session, Template, Unit } from './core/types';
import { finishSession, newId, startSession } from './core/workout';

export type Account = { email: string; token: string; cursor: number; lastPush: number; lastSyncAt?: number };

type State = DataState & {
  active: Session | null; // the workout in progress; persisted on every change (FR-13, NFR-13)
  account: Account | null;
  syncError: string | null;
};

type Actions = {
  setUnit: (unit: Unit) => void;
  addExercise: (name: string, muscle: MuscleGroup) => Exercise;
  saveTemplate: (t: Template) => void;
  deleteTemplate: (id: string) => void;
  duplicateTemplate: (id: string) => void;
  start: (templateId: string | null) => void;
  updateActive: (s: Session) => void;
  finishActive: () => Session | null;
  discardActive: () => void;
  saveSession: (s: Session) => void;
  deleteSession: (id: string) => void;
  logBodyweight: (date: string, weight: number) => void;
  deleteBodyweight: (id: string) => void;
  setAccount: (a: Account | null) => void;
  mergeRemote: (changes: Parameters<typeof applyChanges>[1], cursor: number, pushedAt: number) => void;
  setSyncError: (e: string | null) => void;
  clearLocalData: () => void;
};

const empty = (): State => ({
  exercises: [],
  templates: [],
  sessions: [],
  bodyweight: [],
  settings: { unit: 'kg', updatedAt: 0 },
  active: null,
  account: null,
  syncError: null,
});

const now = () => Date.now();
const upsert = <T extends { id: string }>(list: T[], item: T) =>
  list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
const tombstone = <T extends { id: string; updatedAt: number }>(list: T[], id: string) =>
  list.map((x) => (x.id === id ? { ...x, deleted: true, updatedAt: now() } : x));

export const useStore = create<State & Actions>()(
  persist(
    (set, get) => ({
      ...empty(),
      setUnit: (unit) => set({ settings: { unit, updatedAt: now() } }),
      addExercise: (name, muscle) => {
        const e: Exercise = { id: newId(), name: name.trim(), muscle, custom: true, updatedAt: now() };
        set({ exercises: [...get().exercises, e] });
        return e;
      },
      saveTemplate: (t) => set({ templates: upsert(get().templates, { ...t, updatedAt: now() }) }),
      // TR-10: sessions keep their own copy of the exercises, so deleting a template never touches history.
      deleteTemplate: (id) => set({ templates: tombstone(get().templates, id) }),
      duplicateTemplate: (id) => {
        const t = get().templates.find((x) => x.id === id);
        if (t) set({ templates: [...get().templates, { ...t, id: newId(), name: `${t.name} (copy)`, updatedAt: now() }] });
      },
      start: (templateId) => {
        const t = get().templates.find((x) => x.id === templateId && !x.deleted) ?? null;
        set({ active: startSession(t, get().sessions) });
      },
      updateActive: (s) => set({ active: s }),
      finishActive: () => {
        const a = get().active;
        if (!a) return null;
        const done = finishSession(a);
        set({ active: null, sessions: [...get().sessions, done] });
        return done;
      },
      discardActive: () => set({ active: null }),
      saveSession: (s) => set({ sessions: upsert(get().sessions, { ...s, updatedAt: now() }) }),
      deleteSession: (id) => set({ sessions: tombstone(get().sessions, id) }),
      logBodyweight: (date, weight) => {
        // One entry per day: logging again on the same date replaces it.
        const existing = get().bodyweight.find((b) => b.date === date && !b.deleted);
        const entry: BodyweightEntry = { id: existing?.id ?? newId(), date, weight, updatedAt: now() };
        set({ bodyweight: upsert(get().bodyweight, entry) });
      },
      deleteBodyweight: (id) => set({ bodyweight: tombstone(get().bodyweight, id) }),
      setAccount: (account) => set({ account, syncError: null }),
      mergeRemote: (changes, cursor, pushedAt) => {
        const s = get();
        const merged = applyChanges(s, changes);
        set({ ...merged, account: s.account && { ...s.account, cursor, lastPush: pushedAt, lastSyncAt: now() }, syncError: null });
      },
      setSyncError: (syncError) => set({ syncError }),
      clearLocalData: () => set(empty()),
    }),
    {
      name: 'workout-data',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ syncError, ...rest }) => rest,
    },
  ),
);

export const allExercises = (custom: Exercise[]) => [...BUILT_IN, ...custom.filter((e) => !e.deleted)];

export const exerciseName = (id: string) =>
  BUILT_IN.find((e) => e.id === id)?.name ?? useStore.getState().exercises.find((e) => e.id === id)?.name ?? 'Unknown exercise';

export const pendingChanges = () => {
  const s = useStore.getState();
  return localChanges(s, s.account?.lastPush ?? 0);
};
