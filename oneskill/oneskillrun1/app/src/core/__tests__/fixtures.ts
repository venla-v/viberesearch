import type { SetEntry, WorkoutSession } from '../types';

let n = 0;
export const DAY = 24 * 60 * 60 * 1000;

/** Local-time timestamp helper. */
export function at(y: number, m: number, d: number, h = 18, min = 0): number {
  return new Date(y, m - 1, d, h, min).getTime();
}

export function set(reps: number | null, weightKg: number | null, completed = true): SetEntry {
  return { id: `set-${++n}`, reps, weightKg, completed };
}

export function session(
  startedAt: number,
  exercises: [exerciseId: string, sets: SetEntry[]][],
  opts: Partial<WorkoutSession> = {},
): WorkoutSession {
  return {
    id: `s-${++n}`,
    name: 'Workout',
    startedAt,
    endedAt: startedAt + 60 * 60 * 1000,
    updatedAt: startedAt,
    exercises: exercises.map(([exerciseId, sets]) => ({ id: `se-${++n}`, exerciseId, sets })),
    ...opts,
  };
}
