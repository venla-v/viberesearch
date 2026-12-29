import type { SetEntry, Workout } from '../types';

let n = 0;
export const seqId = () => `id-${++n}`;

export const DAY = 86_400_000;
export const T0 = new Date(2026, 0, 5, 18, 0, 0).getTime(); // Monday 5 Jan 2026, 18:00 local

export function set(reps: number | null, weight: number | null, completed = true): SetEntry {
  return { id: seqId(), reps, weight, completed };
}

export function workout(
  startedAt: number,
  exercises: Array<[string, SetEntry[]]>,
  opts: Partial<Workout> = {},
): Workout {
  return {
    id: seqId(),
    name: 'W',
    startedAt,
    endedAt: startedAt + 3600_000,
    durationSec: 3600,
    updatedAt: startedAt,
    exercises: exercises.map(([exerciseId, sets]) => ({ key: seqId(), exerciseId, sets })),
    ...opts,
  };
}
