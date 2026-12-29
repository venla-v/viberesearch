import type { LoggedSet, Session } from '../types';

let n = 0;
export const DAY = 24 * 3600 * 1000;
export const T0 = Date.UTC(2026, 0, 5, 10); // Monday 5 Jan 2026, 10:00 UTC

export function set(reps: number | null, weightKg: number | null, completed = true): LoggedSet {
  return { id: `set${n++}`, reps, weightKg, completed };
}

export function session(day: number, exercises: Record<string, LoggedSet[]>, minutes = 60, extra: Partial<Session> = {}): Session {
  const startedAt = T0 + day * DAY;
  const id = extra.id ?? `s${n++}`;
  return {
    id,
    name: 'Workout',
    startedAt,
    endedAt: startedAt + minutes * 60000,
    updatedAt: startedAt,
    exercises: Object.entries(exercises).map(([exerciseId, sets]) => ({ id: `row${n++}`, exerciseId, sets })),
    ...extra,
  };
}
