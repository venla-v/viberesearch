import type { SetEntry, Workout } from '../types';

let counter = 0;
export function id(prefix = 'id'): string {
  counter++;
  return `${prefix}-${counter}`;
}

export const DAY = 24 * 60 * 60 * 1000;
export const T0 = Date.UTC(2026, 0, 5, 10, 0, 0); // Monday 5 Jan 2026 10:00 UTC

export function set(reps: number | null, weight: number | null, completed = true): SetEntry {
  return { id: id('set'), reps, weight, completed, completedAt: completed ? T0 : null };
}

export function workout(
  startedAt: number,
  exercises: { exerciseId: string; sets: SetEntry[] }[],
  opts: { durationMin?: number; name?: string; id?: string } = {},
): Workout {
  return {
    id: opts.id ?? id('w'),
    name: opts.name ?? 'Workout',
    templateId: null,
    startedAt,
    endedAt: startedAt + (opts.durationMin ?? 60) * 60000,
    exercises: exercises.map((e) => ({ id: id('we'), exerciseId: e.exerciseId, sets: e.sets })),
    updatedAt: startedAt,
  };
}

export function byId(list: Workout[]): Record<string, Workout> {
  return Object.fromEntries(list.map((w) => [w.id, w]));
}
