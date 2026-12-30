import type { Workout, WorkoutSet } from '../types';

export const DAY = 86_400_000;
export const NOW = new Date(2026, 5, 15, 18, 0).getTime(); // Mon 15 Jun 2026, 18:00 local

let n = 0;
export const set = (reps: number | null, weightKg: number | null, completed = true): WorkoutSet => ({
  id: `s${++n}`, reps, weightKg, completed,
});

export function workout(daysAgo: number, exercises: Record<string, WorkoutSet[]>, opts: Partial<Workout> = {}): Workout {
  const startedAt = NOW - daysAgo * DAY;
  return {
    id: `w${++n}`, name: 'Workout', startedAt, endedAt: startedAt + 60 * 60000, updatedAt: startedAt,
    exercises: Object.entries(exercises).map(([exerciseId, sets]) => ({ id: `we${++n}`, exerciseId, sets })),
    ...opts,
  };
}
