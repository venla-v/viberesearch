/**
 * Statistics computed from stored workout data (TR-5). All functions are pure and
 * linear in the number of sets, so several years of history stays fast (NFR-10).
 * Buckets use the device's local calendar; weeks start on Monday (ISO).
 */
import { finishedWorkouts } from './history';
import { estimateOneRepMax } from './oneRepMax';
import type { BodyweightEntry, WorkoutSession } from './types';

export type TimeRange = 'week' | 'month' | '6months' | 'year' | 'all';
export const TIME_RANGES: TimeRange[] = ['week', 'month', '6months', 'year', 'all'];
export type Granularity = 'day' | 'week' | 'month';

export interface Point {
  t: number;
  value: number;
}

export interface Bucket {
  start: number;
  end: number;
}

const DAY = 86400000;

export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function startOfWeek(t: number): number {
  const d = new Date(startOfDay(t));
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow);
  return d.getTime();
}

export function startOfMonth(t: number): number {
  const d = new Date(startOfDay(t));
  d.setDate(1);
  return d.getTime();
}

function addDays(t: number, n: number): number {
  const d = new Date(t);
  d.setDate(d.getDate() + n);
  return d.getTime();
}

function addMonths(t: number, n: number): number {
  const d = new Date(t);
  d.setMonth(d.getMonth() + n);
  return d.getTime();
}

/**
 * First instant included in a range. "week" = the last 7 days including today, "month" =
 * the last 30 days, and so on. For "all" it is the earliest data point (or today).
 */
export function rangeStart(range: TimeRange, now: number, earliest?: number): number {
  const today = startOfDay(now);
  switch (range) {
    case 'week':
      return addDays(today, -6);
    case 'month':
      return addDays(today, -29);
    case '6months':
      return addMonths(today, -6);
    case 'year':
      return addMonths(today, -12);
    case 'all':
      return earliest != null ? startOfDay(Math.min(earliest, now)) : today;
  }
}

export function granularityFor(range: TimeRange, start: number, now: number): Granularity {
  if (range === 'week') return 'day';
  if (range === 'month' || range === '6months') return 'week';
  if (range === 'year') return 'month';
  return now - start <= 120 * DAY ? 'week' : 'month';
}

export function makeBuckets(start: number, now: number, g: Granularity): Bucket[] {
  const out: Bucket[] = [];
  let s = g === 'day' ? startOfDay(start) : g === 'week' ? startOfWeek(start) : startOfMonth(start);
  const step = (t: number) => (g === 'day' ? addDays(t, 1) : g === 'week' ? addDays(t, 7) : addMonths(t, 1));
  while (s <= now) {
    const e = step(s);
    out.push({ start: s, end: e });
    s = e;
  }
  return out;
}

function inRange<T>(items: T[], time: (x: T) => number, start: number, now: number): T[] {
  return items.filter((x) => time(x) >= start && time(x) <= now);
}

function earliestWorkout(workouts: WorkoutSession[]): number | undefined {
  const f = finishedWorkouts(workouts);
  return f.length ? f[f.length - 1].startedAt : undefined;
}

export interface BucketValue extends Bucket {
  value: number;
}

export interface CountSeries {
  granularity: Granularity;
  total: number;
  buckets: BucketValue[];
}

function bucketize(
  buckets: Bucket[],
  items: { t: number; value: number }[],
): BucketValue[] {
  const out = buckets.map((b) => ({ ...b, value: 0 }));
  let i = 0;
  const sorted = items.slice().sort((a, b) => a.t - b.t);
  for (const it of sorted) {
    while (i < out.length && it.t >= out[i].end) i++;
    if (i >= out.length) break;
    if (it.t >= out[i].start) out[i].value += it.value;
  }
  return out;
}

/** FR-23: number of finished workouts per day/week/month in the selected range. */
export function workoutCounts(workouts: WorkoutSession[], range: TimeRange, now: number): CountSeries {
  const start = rangeStart(range, now, earliestWorkout(workouts));
  const g = granularityFor(range, start, now);
  const items = inRange(finishedWorkouts(workouts), (w) => w.startedAt, start, now).map((w) => ({
    t: w.startedAt,
    value: 1,
  }));
  return { granularity: g, total: items.length, buckets: bucketize(makeBuckets(start, now, g), items) };
}

/** FR-24: duration of each finished workout in the range, in minutes, oldest first. */
export function durationSeries(workouts: WorkoutSession[], range: TimeRange, now: number): Point[] {
  const start = rangeStart(range, now, earliestWorkout(workouts));
  return inRange(finishedWorkouts(workouts), (w) => w.startedAt, start, now)
    .map((w) => ({ t: w.startedAt, value: Math.round(((w.endedAt ?? w.startedAt) - w.startedAt) / 60000) }))
    .sort((a, b) => a.t - b.t);
}

export interface VolumeSeries {
  granularity: Granularity;
  totalSets: number;
  totalReps: number;
  sets: BucketValue[];
  reps: BucketValue[];
}

/** FR-25: completed sets and reps per bucket, for all exercises or a single one. */
export function volumeSeries(
  workouts: WorkoutSession[],
  range: TimeRange,
  now: number,
  exerciseId: string | null = null,
): VolumeSeries {
  const start = rangeStart(range, now, earliestWorkout(workouts));
  const g = granularityFor(range, start, now);
  const setItems: Point[] = [];
  const repItems: Point[] = [];
  for (const w of inRange(finishedWorkouts(workouts), (x) => x.startedAt, start, now)) {
    for (const e of w.exercises) {
      if (exerciseId && e.exerciseId !== exerciseId) continue;
      for (const s of e.sets) {
        if (!s.completed) continue;
        setItems.push({ t: w.startedAt, value: 1 });
        repItems.push({ t: w.startedAt, value: s.reps });
      }
    }
  }
  const buckets = makeBuckets(start, now, g);
  return {
    granularity: g,
    totalSets: setItems.length,
    totalReps: repItems.reduce((n, p) => n + p.value, 0),
    sets: bucketize(buckets, setItems),
    reps: bucketize(buckets, repItems),
  };
}

export interface ProgressPoint {
  t: number;
  workoutId: string;
  /** Heaviest completed set's weight in this session. */
  topSetKg: number;
  /** Reps of that heaviest set (the most reps if several sets share the weight). */
  topSetReps: number;
  /** Best estimated 1RM over all completed sets in the session. */
  e1rmKg: number;
}

/**
 * FR-27: per-session top-set weight and estimated 1RM for one exercise, oldest first.
 * Sessions where every set has weight 0 (e.g. bodyweight-only) are skipped.
 */
export function exerciseProgress(
  workouts: WorkoutSession[],
  exerciseId: string,
  range: TimeRange = 'all',
  now: number = Date.now(),
): ProgressPoint[] {
  const start = rangeStart(range, now, earliestWorkout(workouts));
  const out: ProgressPoint[] = [];
  for (const w of inRange(finishedWorkouts(workouts), (x) => x.startedAt, start, now)) {
    let top = 0;
    let topReps = 0;
    let e1rm = 0;
    for (const e of w.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const s of e.sets) {
        if (!s.completed || s.reps <= 0 || s.weightKg <= 0) continue;
        if (s.weightKg > top || (s.weightKg === top && s.reps > topReps)) {
          top = s.weightKg;
          topReps = s.reps;
        }
        e1rm = Math.max(e1rm, estimateOneRepMax(s.weightKg, s.reps));
      }
    }
    if (top > 0) out.push({ t: w.startedAt, workoutId: w.id, topSetKg: top, topSetReps: topReps, e1rmKg: e1rm });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** FR-26: bodyweight entries in range as points (date at local noon), oldest first. */
export function bodyweightSeries(entries: BodyweightEntry[], range: TimeRange, now: number): Point[] {
  const pts = entries
    .filter((e) => !e.deletedAt)
    .map((e) => ({ t: dateKeyToTime(e.date), value: e.weightKg }))
    .sort((a, b) => a.t - b.t);
  const start = rangeStart(range, now, pts[0]?.t);
  return pts.filter((p) => p.t >= start && p.t <= startOfDay(now) + DAY);
}

/** Exercise ids the user has finished at least one set of, most frequent first. */
export function exercisesWithHistory(workouts: WorkoutSession[]): string[] {
  const counts = new Map<string, number>();
  for (const w of finishedWorkouts(workouts)) {
    for (const e of w.exercises) {
      if (e.sets.some((s) => s.completed)) counts.set(e.exerciseId, (counts.get(e.exerciseId) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

export function toDateKey(t: number): string {
  const d = new Date(t);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function dateKeyToTime(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0).getTime();
}

export function isValidDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  return toDateKey(dateKeyToTime(key)) === key;
}
