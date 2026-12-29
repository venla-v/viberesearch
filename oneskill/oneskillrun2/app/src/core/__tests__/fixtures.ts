import { setIdGenerator } from '../id';
import type { SetEntry, WorkoutSession } from '../types';

let counter = 0;
export function useDeterministicIds(): void {
  counter = 0;
  setIdGenerator(() => `id-${++counter}`);
}

export const DAY = 24 * 60 * 60 * 1000;
/** A fixed local-time reference: Wednesday 2026-06-17 12:00. */
export const NOW = new Date(2026, 5, 17, 12, 0, 0).getTime();

export function set(reps: number, weightKg: number, completed = true): SetEntry {
  return { id: `s-${reps}-${weightKg}-${Math.random()}`, reps, weightKg, completed };
}

export function session(
  id: string,
  startedAt: number,
  exercises: { exerciseId: string; sets: SetEntry[] }[],
  opts: Partial<WorkoutSession> = {},
): WorkoutSession {
  return {
    id,
    name: 'Workout',
    startedAt,
    endedAt: startedAt + 60 * 60 * 1000,
    createdAt: startedAt,
    updatedAt: startedAt,
    exercises: exercises.map((e, i) => ({ id: `${id}-e${i}`, exerciseId: e.exerciseId, sets: e.sets })),
    ...opts,
  };
}
