import { durationMs } from './workout';
import { finished } from './history';
import { estimateOneRepMax } from './oneRepMax';
import type { BodyweightEntry, Workout } from './types';

/** Time ranges for graphs (FR-30) and the period of workout counts (FR-23). */
export const RANGES = ['week', 'month', '6months', 'year', 'all'] as const;
export type Range = (typeof RANGES)[number];
export type Granularity = 'day' | 'week' | 'month';

const DAY = 86_400_000;

export const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Weeks start on Monday (ISO 8601). */
export const startOfWeek = (t: number) => {
  const d = new Date(startOfDay(t));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
};

export const startOfMonth = (t: number) => {
  const d = new Date(startOfDay(t));
  d.setDate(1);
  return d.getTime();
};

function addStep(t: number, g: Granularity): number {
  const d = new Date(t);
  if (g === 'day') d.setDate(d.getDate() + 1);
  else if (g === 'week') d.setDate(d.getDate() + 7);
  else d.setMonth(d.getMonth() + 1);
  return d.getTime();
}

const startOf = (t: number, g: Granularity) => (g === 'day' ? startOfDay(t) : g === 'week' ? startOfWeek(t) : startOfMonth(t));

export function granularityFor(range: Range): Granularity {
  return range === 'week' ? 'day' : range === 'month' || range === '6months' ? 'week' : 'month';
}

/**
 * Start of the range. "week" = the last 7 days including today, and so on.
 * "all" starts at the earliest data point (or today when there is none).
 */
export function rangeStart(range: Range, now: number, earliest?: number): number {
  const d = new Date(startOfDay(now));
  switch (range) {
    case 'week': d.setDate(d.getDate() - 6); break;
    case 'month': d.setMonth(d.getMonth() - 1); d.setDate(d.getDate() + 1); break;
    case '6months': d.setMonth(d.getMonth() - 6); d.setDate(d.getDate() + 1); break;
    case 'year': d.setFullYear(d.getFullYear() - 1); d.setDate(d.getDate() + 1); break;
    case 'all': return startOfDay(Math.min(earliest ?? now, now));
  }
  return d.getTime();
}

export interface Bucket<T> {
  start: number;
  end: number;
  value: T;
}

/** Continuous buckets covering [from, now], including empty ones. */
export function makeBuckets<T>(from: number, now: number, g: Granularity, init: () => T): Bucket<T>[] {
  const out: Bucket<T>[] = [];
  for (let s = startOf(from, g); s <= now; s = addStep(s, g)) out.push({ start: s, end: addStep(s, g), value: init() });
  return out;
}

function bucketIndex<T>(buckets: Bucket<T>[], t: number): number {
  // Buckets are sorted; binary search keeps this fast with years of history (NFR-10).
  let lo = 0;
  let hi = buckets.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (t < buckets[mid].start) hi = mid - 1;
    else if (t >= buckets[mid].end) lo = mid + 1;
    else return mid;
  }
  return -1;
}

function inRange(workouts: Workout[], range: Range, now: number) {
  const done = finished(workouts);
  const earliest = done.length ? done[done.length - 1].startedAt : undefined;
  const from = rangeStart(range, now, earliest);
  return { from, list: done.filter((w) => w.startedAt >= from && w.startedAt <= now).reverse() };
}

/** FR-23: workouts per bucket, and the total for the period. */
export function workoutCounts(workouts: Workout[], range: Range, now: number) {
  const { from, list } = inRange(workouts, range, now);
  const buckets = makeBuckets(from, now, granularityFor(range), () => 0);
  for (const w of list) {
    const i = bucketIndex(buckets, w.startedAt);
    if (i >= 0) buckets[i].value += 1;
  }
  return { total: list.length, buckets };
}

export interface Point {
  t: number;
  value: number;
}

/** FR-24: duration of each workout in minutes, oldest first. */
export function durationSeries(workouts: Workout[], range: Range, now: number): Point[] {
  return inRange(workouts, range, now).list.map((w) => ({ t: w.startedAt, value: Math.round(durationMs(w) / 60000) }));
}

/** FR-25: completed sets and reps per bucket, overall or for one exercise. */
export function setsAndReps(workouts: Workout[], range: Range, now: number, exerciseId?: string | null) {
  const { from, list } = inRange(workouts, range, now);
  const buckets = makeBuckets(from, now, granularityFor(range), () => ({ sets: 0, reps: 0 }));
  let sets = 0;
  let reps = 0;
  for (const w of list) {
    const i = bucketIndex(buckets, w.startedAt);
    for (const e of w.exercises) {
      if (exerciseId && e.exerciseId !== exerciseId) continue;
      for (const s of e.sets) {
        if (!s.completed) continue;
        sets += 1;
        reps += s.reps ?? 0;
        if (i >= 0) {
          buckets[i].value.sets += 1;
          buckets[i].value.reps += s.reps ?? 0;
        }
      }
    }
  }
  return { totalSets: sets, totalReps: reps, buckets };
}

export interface ProgressPoint {
  t: number;
  topSetKg: number;
  e1rmKg: number;
}

/** FR-27: per session, the heaviest completed set and the best estimated 1RM. */
export function exerciseProgress(workouts: Workout[], exerciseId: string, range: Range, now: number): ProgressPoint[] {
  const out: ProgressPoint[] = [];
  for (const w of inRange(workouts, range, now).list) {
    let top = 0;
    let best = 0;
    for (const e of w.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const s of e.sets) {
        if (!s.completed || !s.reps || s.weightKg == null) continue;
        top = Math.max(top, s.weightKg);
        best = Math.max(best, estimateOneRepMax(s.weightKg, s.reps) ?? 0);
      }
    }
    if (top > 0) out.push({ t: w.startedAt, topSetKg: top, e1rmKg: best });
  }
  return out;
}

/** "YYYY-MM-DD" in local time → timestamp at local noon (avoids DST edge cases). */
export function dateKeyToTime(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
}

export function toDateKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** FR-26: bodyweight over the range, oldest first. */
export function bodyweightSeries(entries: BodyweightEntry[], range: Range, now: number): Point[] {
  const pts = entries.map((e) => ({ t: dateKeyToTime(e.date), value: e.weightKg })).sort((a, b) => a.t - b.t);
  const from = rangeStart(range, now, pts[0]?.t);
  return pts.filter((p) => p.t >= from && p.t <= now + DAY);
}
