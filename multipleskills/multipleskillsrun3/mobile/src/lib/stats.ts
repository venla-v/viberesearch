// Statistics computed from stored workouts (TR-5). All functions are pure and take `now` for testability.
import type { BodyweightEntry, Workout } from './types';
import { finishedWorkouts } from './history';
import { estimate1RM } from './oneRm';
import type { Point } from './predict';

export type Range = 'week' | 'month' | '6m' | 'year' | 'all';
export const RANGES: Range[] = ['week', 'month', '6m', 'year', 'all'];
type BucketSize = 'day' | 'week' | 'month';

const DAY = 86400000;
const RANGE_DAYS: Record<Exclude<Range, 'all'>, number> = { week: 7, month: 30, '6m': 182, year: 365 };
const BUCKET: Record<Range, BucketSize> = { week: 'day', month: 'week', '6m': 'week', year: 'month', all: 'month' };

const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

export function bucketStart(t: number, size: BucketSize): number {
  const d = new Date(startOfDay(t));
  if (size === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
  if (size === 'month') d.setDate(1);
  return d.getTime();
}

function nextBucket(t: number, size: BucketSize): number {
  const d = new Date(t);
  if (size === 'day') d.setDate(d.getDate() + 1);
  if (size === 'week') d.setDate(d.getDate() + 7);
  if (size === 'month') d.setMonth(d.getMonth() + 1);
  return d.getTime();
}

/** Start of the selected range. "all" starts at the earliest data point (or today if none). */
export function rangeStart(range: Range, now: number, earliest?: number): number {
  if (range === 'all') return startOfDay(earliest ?? now);
  return startOfDay(now - (RANGE_DAYS[range] - 1) * DAY);
}

export const inRange = <T extends { t: number }>(points: T[], range: Range, now: number) => {
  const start = rangeStart(range, now, points[0]?.t);
  return points.filter((p) => p.t >= start && p.t <= now);
};

export interface Bucket {
  t: number;
  workouts: number;
  sets: number;
  reps: number;
}

/** Per-period counts of workouts, completed sets and reps (FR-23, FR-25). */
export function periodTotals(workouts: Workout[], range: Range, now: number, exerciseId?: string): Bucket[] {
  const done = finishedWorkouts(workouts);
  const size = BUCKET[range];
  const firstDay = rangeStart(range, now, done[done.length - 1]?.startedAt);
  const buckets: Bucket[] = [];
  for (let t = bucketStart(firstDay, size); t <= now; t = nextBucket(t, size)) buckets.push({ t, workouts: 0, sets: 0, reps: 0 });
  const index = new Map(buckets.map((b, i) => [b.t, i]));
  for (const w of done) {
    if (w.startedAt < firstDay || w.startedAt > now) continue;
    const b = buckets[index.get(bucketStart(w.startedAt, size)) ?? -1];
    if (!b) continue;
    const sets = w.exercises.filter((e) => !exerciseId || e.exerciseId === exerciseId).flatMap((e) => e.sets.filter((s) => s.completed));
    if (exerciseId && !sets.length) continue;
    b.workouts += 1;
    b.sets += sets.length;
    b.reps += sets.reduce((n, s) => n + (s.reps ?? 0), 0);
  }
  return buckets;
}

export const bucketSize = (range: Range) => BUCKET[range];

/** Workout duration in minutes, one point per workout, oldest first (FR-24). */
export const durationSeries = (workouts: Workout[]): Point[] =>
  finishedWorkouts(workouts).reverse().map((w) => ({ t: w.startedAt, v: Math.round((w.endedAt! - w.startedAt) / 60000) }));

export interface ProgressPoint {
  t: number;
  topSet: number;
  e1rm: number;
}

/** Per session: heaviest completed set and best estimated 1RM for the exercise, oldest first (FR-27). */
export function exerciseProgress(workouts: Workout[], exerciseId: string): ProgressPoint[] {
  const out: ProgressPoint[] = [];
  for (const w of finishedWorkouts(workouts).reverse()) {
    const sets = w.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets)
      .filter((s) => s.completed && s.weight != null && (s.reps ?? 0) > 0);
    if (!sets.length) continue;
    out.push({
      t: w.startedAt,
      topSet: Math.max(...sets.map((s) => s.weight!)),
      e1rm: Math.max(...sets.map((s) => estimate1RM(s.weight, s.reps)!)),
    });
  }
  return out;
}

export const bodyweightSeries = (entries: BodyweightEntry[]): Point[] =>
  entries.filter((e) => !e.deleted)
    .map((e) => ({ t: new Date(`${e.date}T12:00:00`).getTime(), v: e.weight }))
    .sort((a, b) => a.t - b.t);
