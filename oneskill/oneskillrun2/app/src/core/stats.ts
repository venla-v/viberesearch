import { countedSets, exerciseHistory, finishedSessions } from './history';
import type { BodyweightEntry, ID, WorkoutSession } from './types';

/** FR-30: selectable time ranges. */
export type TimeRange = 'week' | 'month' | '6months' | 'year' | 'all';
export const TIME_RANGES: TimeRange[] = ['week', 'month', '6months', 'year', 'all'];

export type BucketUnit = 'day' | 'week' | 'month';

const DAY = 24 * 60 * 60 * 1000;
const RANGE_DAYS: Record<Exclude<TimeRange, 'all'>, number> = { week: 7, month: 30, '6months': 182, year: 365 };

export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Weeks start on Monday (ISO). */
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

export function startOfBucket(t: number, unit: BucketUnit): number {
  return unit === 'day' ? startOfDay(t) : unit === 'week' ? startOfWeek(t) : startOfMonth(t);
}

export function nextBucket(t: number, unit: BucketUnit): number {
  const d = new Date(t);
  if (unit === 'day') d.setDate(d.getDate() + 1);
  else if (unit === 'week') d.setDate(d.getDate() + 7);
  else d.setMonth(d.getMonth() + 1);
  return d.getTime();
}

export function bucketUnitFor(range: TimeRange): BucketUnit {
  switch (range) {
    case 'week':
      return 'day';
    case 'month':
    case '6months':
      return 'week';
    default:
      return 'month';
  }
}

/** Inclusive start of a range. For 'all', the earliest data point (or today if no data). */
export function rangeStart(range: TimeRange, now: number, earliest?: number): number {
  if (range === 'all') return startOfDay(earliest ?? now);
  return startOfDay(now - (RANGE_DAYS[range] - 1) * DAY);
}

export function inRange(t: number, range: TimeRange, now: number, earliest?: number): boolean {
  return t >= rangeStart(range, now, earliest) && t <= now;
}

export interface Bucket<V> {
  start: number;
  value: V;
}

/** Empty buckets covering [rangeStart, now], so gaps show as zero rather than disappearing. */
export function makeBuckets<V>(range: TimeRange, now: number, earliest: number | undefined, init: () => V): Bucket<V>[] {
  const unit = bucketUnitFor(range);
  const out: Bucket<V>[] = [];
  let t = startOfBucket(rangeStart(range, now, earliest), unit);
  // Safety cap: 20 years of months.
  while (t <= now && out.length < 400) {
    out.push({ start: t, value: init() });
    t = nextBucket(t, unit);
  }
  return out;
}

function findBucket<V>(buckets: Bucket<V>[], t: number): Bucket<V> | undefined {
  // Buckets are sorted; binary search for the last bucket with start <= t.
  let lo = 0;
  let hi = buckets.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (buckets[mid].start <= t) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans >= 0 ? buckets[ans] : undefined;
}

function earliestSession(list: WorkoutSession[]): number | undefined {
  return list.length ? Math.min(...list.map((s) => s.startedAt)) : undefined;
}

/** FR-23: number of workouts in the period, total and per bucket. */
export function workoutCounts(
  sessions: Record<ID, WorkoutSession> | WorkoutSession[],
  range: TimeRange,
  now: number,
): { total: number; buckets: Bucket<number>[] } {
  const list = finishedSessions(sessions);
  const earliest = earliestSession(list);
  const buckets = makeBuckets(range, now, earliest, () => 0);
  let total = 0;
  for (const s of list) {
    if (!inRange(s.startedAt, range, now, earliest)) continue;
    const b = findBucket(buckets, s.startedAt);
    if (b) {
      b.value++;
      total++;
    }
  }
  return { total, buckets };
}

export interface DurationPoint {
  t: number;
  minutes: number;
}

/** FR-24: workout durations over time (one point per workout), plus the average. */
export function durationSeries(
  sessions: Record<ID, WorkoutSession> | WorkoutSession[],
  range: TimeRange,
  now: number,
): { points: DurationPoint[]; averageMinutes: number } {
  const list = finishedSessions(sessions);
  const earliest = earliestSession(list);
  const points = list
    .filter((s) => inRange(s.startedAt, range, now, earliest))
    .map((s) => ({ t: s.startedAt, minutes: Math.round(((s.endedAt! - s.startedAt) / 60000) * 10) / 10 }))
    .sort((a, b) => a.t - b.t);
  const averageMinutes = points.length ? points.reduce((a, p) => a + p.minutes, 0) / points.length : 0;
  return { points, averageMinutes };
}

export interface SetsReps {
  sets: number;
  reps: number;
}

/** FR-25: total sets and reps over time, overall (exerciseId = null) or for one exercise. */
export function setsAndReps(
  sessions: Record<ID, WorkoutSession> | WorkoutSession[],
  range: TimeRange,
  now: number,
  exerciseId: ID | null,
): { totals: SetsReps; buckets: Bucket<SetsReps>[] } {
  const list = finishedSessions(sessions);
  const earliest = earliestSession(list);
  const buckets = makeBuckets<SetsReps>(range, now, earliest, () => ({ sets: 0, reps: 0 }));
  const totals: SetsReps = { sets: 0, reps: 0 };
  for (const s of list) {
    if (!inRange(s.startedAt, range, now, earliest)) continue;
    const b = findBucket(buckets, s.startedAt);
    if (!b) continue;
    for (const e of s.exercises) {
      if (exerciseId !== null && e.exerciseId !== exerciseId) continue;
      for (const set of countedSets(e.sets)) {
        b.value.sets++;
        b.value.reps += set.reps;
        totals.sets++;
        totals.reps += set.reps;
      }
    }
  }
  return { totals, buckets };
}

export interface ValuePoint {
  t: number;
  value: number;
}

export function dateKeyToTime(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

export function timeToDateKey(t: number): string {
  const d = new Date(t);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** FR-26: bodyweight over time. If several entries share a date the latest-updated one wins. */
export function bodyweightSeries(
  entries: Record<ID, BodyweightEntry> | BodyweightEntry[],
  range: TimeRange,
  now: number,
): ValuePoint[] {
  const list = (Array.isArray(entries) ? entries : Object.values(entries)).filter((e) => !e.deleted);
  const byDate = new Map<string, BodyweightEntry>();
  for (const e of list) {
    const prev = byDate.get(e.date);
    if (!prev || e.updatedAt > prev.updatedAt) byDate.set(e.date, e);
  }
  const points = [...byDate.values()].map((e) => ({ t: dateKeyToTime(e.date), value: e.weightKg }));
  const earliest = points.length ? Math.min(...points.map((p) => p.t)) : undefined;
  return points.filter((p) => inRange(p.t, range, now, earliest)).sort((a, b) => a.t - b.t);
}

export interface ProgressPoint {
  t: number;
  topSetKg: number;
  e1rmKg: number;
}

/** FR-27: per-session top-set weight and best estimated 1RM for one exercise, oldest first. */
export function exerciseProgress(
  sessions: Record<ID, WorkoutSession> | WorkoutSession[],
  exerciseId: ID,
  range: TimeRange,
  now: number,
): ProgressPoint[] {
  const hist = exerciseHistory(sessions, exerciseId).filter((h) => h.topSetWeightKg > 0);
  const earliest = hist.length ? Math.min(...hist.map((h) => h.date)) : undefined;
  return hist
    .filter((h) => inRange(h.date, range, now, earliest))
    .map((h) => ({ t: h.date, topSetKg: h.topSetWeightKg, e1rmKg: h.bestE1rmKg }))
    .sort((a, b) => a.t - b.t);
}

/** Exercises the user has logged at least once, most frequently done first. */
export function loggedExerciseIds(sessions: Record<ID, WorkoutSession> | WorkoutSession[]): ID[] {
  const counts = new Map<ID, number>();
  for (const s of finishedSessions(sessions)) {
    for (const e of s.exercises) {
      if (countedSets(e.sets).length) counts.set(e.exerciseId, (counts.get(e.exerciseId) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
