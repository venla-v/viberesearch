import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ActiveWorkout } from '../core/types';
import { deviceStorage } from './storage';

/**
 * The workout in progress lives in its own small store that is written to device storage on
 * every change, so nothing is lost if the app is closed or crashes mid-workout (FR-13, NFR-13).
 */
interface WorkoutStore {
  active: ActiveWorkout | null;
  restEndsAt: number | null;
  start(w: ActiveWorkout): void;
  update(fn: (w: ActiveWorkout) => ActiveWorkout): void;
  clear(): void;
  setRest(endsAt: number | null): void;
}

export const useWorkout = create<WorkoutStore>()(
  persist(
    (set, get) => ({
      active: null,
      restEndsAt: null,
      start(w) {
        set({ active: w, restEndsAt: null });
      },
      update(fn) {
        const a = get().active;
        if (a) set({ active: fn(a) });
      },
      clear() {
        set({ active: null, restEndsAt: null });
      },
      setRest(endsAt) {
        set({ restEndsAt: endsAt });
      },
    }),
    { name: 'workout-active-v1', storage: deviceStorage, version: 1 },
  ),
);
