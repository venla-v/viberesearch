import type { WorkoutSession, WorkoutSet } from '../types';

export const DAY = 86400000;
/** 2026-06-01T10:00:00Z, a Monday. */
export const T0 = Date.UTC(2026, 5, 1, 10, 0, 0);

let n = 0;
export function set(weightKg: number, reps: number, completed = true): WorkoutSet {
  return { id: `s${++n}`, weightKg, reps, completed };
}

export function workout(
  id: string,
  startedAt: number,
  exercises: { exerciseId: string; sets: WorkoutSet[] }[],
  opts: Partial<WorkoutSession> = {},
): WorkoutSession {
  return {
    id,
    name: `W ${id}`,
    updatedAt: startedAt,
    startedAt,
    endedAt: startedAt + 60 * 60000,
    templateId: null,
    exercises: exercises.map((e, i) => ({ key: `${id}-k${i}`, ...e })),
    ...opts,
  };
}
