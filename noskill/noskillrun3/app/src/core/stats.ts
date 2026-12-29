// Statistics computed from stored workout data (FR-23..FR-27, FR-30, TR-5).
// All functions are O(number of workouts + sets) so several years of history
// stay fast (NFR-10).

import {
  addDays,
  addMonths,
  addYears,
  DAY_MS,
  fromDateKey,
  startOfDay,
  startOfMonth,
  startOfWeek,
  startOfYear,
} from './dates';
import { isCountedSet } from './history';
import { estimateOneRepMax } from './oneRm';
import type { BodyweightEntry, Workout } from './types';

export type TimeRange = 'week' | 'month' | '6months' | 'year' | 'all';
export const TIME_RANGES: TimeRange[] = ['week', 'month', '6months', 'year', 'all'];

export type BucketSize = 'day' | 'week' | 'month' | 'year';

export interface Bucket {
  start: number;
  end: number; // exclusive
  size: BucketSize;
}

/** Start of the range (inclusive). For 'all', the earliest data point (or now). */
export function rangeStart(range: TimeRange, now: number, earliest?: number | null): number {
  switch (range) {
    case 'week':
      return addDays(startOfDay(now), -6);
    case 'month':
      return addDays(startOfDay(addMonths(now, -1)), 1);
    case '6months':
      return addDays(startOfDay(addMonths(now, -6)), 1);
    case 'year':
      return addDays(startOfDay(addYears(now, -1)), 1);
    case 'all':
      return earliest !== undefined && earliest !== null ? startOfDay(Math.min(earliest, now)) : startOfDay(now);
  }
}

function bucketStartFn(size: BucketSize): (t: number) => number {
  switch (size) {
    case 'day':
      return startOfDay;
    case 'week':
      return startOfWeek;
    case 'month':
      return startOfMonth;
    case 'year':
      return startOfYear;
  }
}

function nextBucket(t: number, size: BucketSize): number {
  switch (size) {
    case 'day':
      return addDays(t, 1);
    case 'week':
      return addDays(t, 7);
    case 'month':
      return addMonths(t, 1);
    case 'year':
      return addYears(t, 1);
  }
}

export function bucketSizeFor(range: TimeRange, start: number, now: number): BucketSize {
  switch (range) {
    case 'week':
      return 'day';
    case 'month':
    case '6months':
      return 'week';
    case 'year':
      return 'month';
    case 'all': {
      const days = (now - start) / DAY_MS;
      if (days <= 62) return 'week';
      if (days <= 3 * 366) return 'month';
      return 'year';
    }
  }
}

/** Contiguous buckets covering [start, now]. */
export function makeBuckets(range: TimeRange, now: number, earliest?: number | null): Bucket[] {
  const start = rangeStart(range, now, earliest);
  const size = bucketSizeFor(range, start, now);
  const startFn = bucketStartFn(size);
  const buckets: Bucket[] = [];
  let t = startFn(start);
  let guard = 0;
  while (t <= now && guard++ < 1000) {
    const end = nextBucket(t, size);
    buckets.push({ start: t, end, size });
    t = end;
  }
  return buckets;
}

function bucketIndex(buckets: Bucket[], t: number): number {
  // Binary search: buckets are sorted and contiguous.
  let lo = 0;
  let hi = buckets.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const b = buckets[mid] as Bucket;
    if (t < b.start) hi = mid - 1;
    else if (t >= b.end) lo = mid + 1;
    else return mid;
  }
  return -1;
}

export function finishedWorkouts(workouts: Record<string, Workout>): Workout[] {
  return Object.values(workouts).filter((w) => w.endedAt !== null);
}

export function earliestWorkout(workouts: Record<string, Workout>): number | null {
  let min: number | null = null;
  for (const w of finishedWorkouts(workouts)) if (min === null || w.startedAt < min) min = w.startedAt;
  return min;
}

export function workoutsInRange(workouts: Record<string, Workout>, range: TimeRange, now: number): Workout[] {
  const start = rangeStart(range, now, earliestWorkout(workouts));
  return finishedWorkouts(workouts)
    .filter((w) => w.startedAt >= start && w.startedAt <= now)
    .sort((a, b) => a.startedAt - b.startedAt);
}

export interface BucketValue {
  start: number;
  end: number;
  size: BucketSize;
  value: number;
}

/** Number of workouts per bucket in the range (FR-23). */
export function workoutCounts(workouts: Record<string, Workout>, range: TimeRange, now: number): BucketValue[] {
  const buckets = makeBuckets(range, now, earliestWorkout(workouts));
  const values = buckets.map((b) => ({ ...b, value: 0 }));
  for (const w of finishedWorkouts(workouts)) {
    const i = bucketIndex(buckets, w.startedAt);
    if (i >= 0) (values[i] as BucketValue).value++;
  }
  return values;
}

export interface Point {
  t: number;
  value: number;
}

/** Duration in minutes of each workout in the range (FR-24). */
export function workoutDurations(workouts: Record<string, Workout>, range: TimeRange, now: number): Point[] {
  return workoutsInRange(workouts, range, now).map((w) => ({
    t: w.startedAt,
    value: Math.round(((w.endedAt as number) - w.startedAt) / 60000),
  }));
}

export interface VolumeBucket extends Bucket {
  sets: number;
  reps: number;
}

/** Total completed sets and reps per bucket, overall or for one exercise (FR-25). */
export function setsAndReps(
  workouts: Record<string, Workout>,
  range: TimeRange,
  now: number,
  exerciseId: string | null = null,
): VolumeBucket[] {
  const buckets = makeBuckets(range, now, earliestWorkout(workouts));
  const out: VolumeBucket[] = buckets.map((b) => ({ ...b, sets: 0, reps: 0 }));
  for (const w of finishedWorkouts(workouts)) {
    const i = bucketIndex(buckets, w.startedAt);
    if (i < 0) continue;
    const target = out[i] as VolumeBucket;
    for (const e of w.exercises) {
      if (exerciseId && e.exerciseId !== exerciseId) continue;
      for (const s of e.sets) {
        if (!isCountedSet(s)) continue;
        target.sets++;
        target.reps += s.reps as number;
      }
    }
  }
  return out;
}

export interface Totals {
  workouts: number;
  sets: number;
  reps: number;
  totalDurationMin: number;
  averageDurationMin: number;
}

export function totalsInRange(
  workouts: Record<string, Workout>,
  range: TimeRange,
  now: number,
  exerciseId: string | null = null,
): Totals {
  const list = workoutsInRange(workouts, range, now);
  let sets = 0;
  let reps = 0;
  let duration = 0;
  let count = 0;
  for (const w of list) {
    let touched = false;
    for (const e of w.exercises) {
      if (exerciseId && e.exerciseId !== exerciseId) continue;
      for (const s of e.sets) {
        if (!isCountedSet(s)) continue;
        touched = true;
        sets++;
        reps += s.reps as number;
      }
    }
    if (!exerciseId || touched) {
      count++;
      duration += ((w.endedAt as number) - w.startedAt) / 60000;
    }
  }
  return {
    workouts: count,
    sets,
    reps,
    totalDurationMin: Math.round(duration),
    averageDurationMin: count ? Math.round(duration / count) : 0,
  };
}

export interface ProgressPoint {
  t: number;
  workoutId: string;
  topSet: number; // heaviest completed set weight, kg
  e1rm: number | null; // best estimated 1RM, kg
}

/**
 * Weight progress per session for one exercise (FR-27): top-set weight and
 * best estimated 1RM. Sessions where the exercise had no weighted sets are skipped.
 */
export function exerciseProgress(workouts: Record<string, Workout>, exerciseId: string): ProgressPoint[] {
  const out: ProgressPoint[] = [];
  for (const w of finishedWorkouts(workouts)) {
    let top = 0;
    let best: number | null = null;
    for (const e of w.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const s of e.sets) {
        if (!isCountedSet(s) || s.weight === null || s.weight <= 0) continue;
        top = Math.max(top, s.weight);
        const e1 = estimateOneRepMax(s.weight, s.reps);
        if (e1 !== null) best = Math.max(best ?? 0, e1);
      }
    }
    if (top > 0) out.push({ t: w.startedAt, workoutId: w.id, topSet: top, e1rm: best });
  }
  return out.sort((a, b) => a.t - b.t);
}

export function filterPointsToRange<T extends { t: number }>(points: T[], range: TimeRange, now: number): T[] {
  const earliest = points.length ? points[0]!.t : null;
  const start = rangeStart(range, now, earliest);
  return points.filter((p) => p.t >= start && p.t <= now);
}

/** Bodyweight entries as time-sorted points (FR-26). */
export function bodyweightSeries(entries: Record<string, BodyweightEntry>): Point[] {
  const pts: Point[] = [];
  for (const e of Object.values(entries)) {
    const t = fromDateKey(e.date);
    if (t !== null) pts.push({ t, value: e.weight });
  }
  return pts.sort((a, b) => a.t - b.t);
}

/** Exercise IDs with any weighted, counted sets – candidates for progress graphs. */
export function exercisesWithProgress(workouts: Record<string, Workout>): string[] {
  const counts = new Map<string, number>();
  for (const w of finishedWorkouts(workouts)) {
    const seen = new Set<string>();
    for (const e of w.exercises) {
      if (seen.has(e.exerciseId)) continue;
      if (e.sets.some((s) => isCountedSet(s) && (s.weight ?? 0) > 0)) {
        seen.add(e.exerciseId);
        counts.set(e.exerciseId, (counts.get(e.exerciseId) ?? 0) + 1);
      }
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
