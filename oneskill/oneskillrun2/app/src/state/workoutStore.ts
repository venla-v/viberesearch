import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { persistStorage } from './storage';
import { getSettings, useDataStore } from './dataStore';
import * as W from '@/core/workout';
import type { ID, WorkoutSession, WorkoutTemplate } from '@/core/types';

/**
 * The workout in progress (FR-7..FR-13). Kept in its own small storage key so each
 * logged set is persisted instantly and the workout survives app restarts (FR-13, NFR-13).
 */
interface WorkoutStore {
  active: WorkoutSession | null;
  /** When the current rest timer ends (ms), if running (FR-15). */
  restEndsAt: number | null;
  startEmpty(name: string): WorkoutSession;
  startFromTemplate(t: WorkoutTemplate): WorkoutSession;
  apply(fn: (s: WorkoutSession, now: number) => WorkoutSession): void;
  toggleSet(exId: ID, setId: ID): void;
  setRest(endsAt: number | null): void;
  /** Finish: saves to history and clears the active workout. */
  finish(): WorkoutSession | null;
  discard(): void;
}

export const useWorkoutStore = create<WorkoutStore>()(
  persist(
    (set, get) => ({
      active: null,
      restEndsAt: null,
      startEmpty: (name) => {
        const s = W.createEmptySession(Date.now(), name);
        set({ active: s, restEndsAt: null });
        return s;
      },
      startFromTemplate: (t) => {
        const s = W.startFromTemplate(t, useDataStore.getState().data.sessions, Date.now());
        set({ active: s, restEndsAt: null });
        return s;
      },
      apply: (fn) => {
        const a = get().active;
        if (a) set({ active: fn(a, Date.now()) });
      },
      toggleSet: (exId, setId) => {
        const a = get().active;
        if (!a) return;
        const wasDone = a.exercises.find((e) => e.id === exId)?.sets.find((x) => x.id === setId)?.completed;
        const next = W.toggleSetCompleted(a, exId, setId, Date.now());
        const st = getSettings();
        set({
          active: next,
          restEndsAt: !wasDone && st.restTimerEnabled ? Date.now() + st.restTimerSeconds * 1000 : get().restEndsAt,
        });
      },
      setRest: (endsAt) => set({ restEndsAt: endsAt }),
      finish: () => {
        const a = get().active;
        if (!a) return null;
        const done = W.finishSession(a, Date.now());
        useDataStore.getState().put('sessions', done);
        set({ active: null, restEndsAt: null });
        return done;
      },
      discard: () => set({ active: null, restEndsAt: null }),
    }),
    { name: 'gymlog-active-workout-v1', storage: persistStorage, version: 1 },
  ),
);
