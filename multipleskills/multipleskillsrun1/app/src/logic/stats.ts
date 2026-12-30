import type { Workout, Point } from './types';
import { finished } from './history';
import { e1rm } from './e1rm';

export type Period = 'week' | 'month' | 'year';
export type Range = 'week' | 'month' | '6months' | 'year' | 'all';

/** Start of the local week (Monday), month or year containing t. Local time, so a late-night workout lands on the user's day. */
export function bucketStart(t: number, p: Period): number {
  const d = new Date(t);
  if (p === 'year') return new Date(d.getFullYear(), 0, 1).getTime();
  if (p === 'month') return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const day = (d.getDay() + 6) % 7;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - day).getTime();
}

export function countWorkouts(ws: Workout[], p: Period): Point[] {
  const m = new Map<number, number>();
  for (const w of finished(ws)) {
    const k = bucketStart(w.startedAt, p);
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m].sort((a, b) => a[0] - b[0]).map(([t, value]) => ({ t, value }));
}

export const durations = (ws: Workout[]): Point[] =>
  finished(ws).map((w) => ({ t: w.startedAt, value: Math.round((w.endedAt! - w.startedAt) / 60000) }));

const countable = (s: { done: boolean; reps: number }) => s.done && s.reps > 0;

/** Completed sets and reps, overall and per session; optionally for one exercise. */
export function volume(ws: Workout[], exerciseId?: string) {
  const perSession = finished(ws).map((w) => {
    const sets = w.exercises
      .filter((e) => !exerciseId || e.exerciseId === exerciseId)
      .flatMap((e) => e.sets.filter(countable));
    return { t: w.startedAt, sets: sets.length, reps: sets.reduce((a, s) => a + s.reps, 0) };
  }).filter((s) => s.sets > 0);
  return {
    sets: perSession.reduce((a, s) => a + s.sets, 0),
    reps: perSession.reduce((a, s) => a + s.reps, 0),
    perSession,
  };
}

/** Per session that included the exercise: heaviest completed set and best estimated 1RM. */
export function exerciseProgress(ws: Workout[], exerciseId: string) {
  const out: { t: number; top: number; e1rm: number }[] = [];
  for (const w of finished(ws)) {
    const sets = w.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets.filter(countable));
    if (!sets.length) continue;
    out.push({
      t: w.startedAt,
      top: Math.max(...sets.map((s) => s.weight)),
      e1rm: Math.max(...sets.map((s) => e1rm(s.weight, s.reps))),
    });
  }
  return out;
}

const RANGE_DAYS: Record<Range, number> = { week: 7, month: 30, '6months': 182, year: 365, all: Infinity };

export function inRange<T extends { t: number }>(pts: T[], r: Range, now = Date.now()): T[] {
  const from = now - RANGE_DAYS[r] * 86400000;
  return pts.filter((p) => p.t >= from);
}
