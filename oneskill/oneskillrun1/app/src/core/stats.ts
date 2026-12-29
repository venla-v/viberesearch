import { finishedSessions, isPerformed } from './history';
import { estimateOneRepMax } from './oneRepMax';
import type { BodyweightEntry, ID, WorkoutSession } from './types';

/** Statistics are computed on the fly from stored workouts (TR-5). All functions are pure. */

export const TIME_RANGES = ['week', 'month', '6months', 'year', 'all'] as const;
export type TimeRange = (typeof TIME_RANGES)[number];
export type Bucket = 'day' | 'week' | 'month';

export interface Point {
  t: number;
  value: number;
}

const DAY = 24 * 60 * 60 * 1000;

export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Weeks start on Monday (ISO 8601). */
export function startOfWeek(t: number): number {
  const d = new Date(startOfDay(t));
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dow);
  return d.getTime();
}

export function startOfMonth(t: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

function startOf(bucket: Bucket, t: number): number {
  return bucket === 'day' ? startOfDay(t) : bucket === 'week' ? startOfWeek(t) : startOfMonth(t);
}

function nextBucket(bucket: Bucket, t: number): number {
  const d = new Date(t);
  if (bucket === 'day') d.setDate(d.getDate() + 1);
  else if (bucket === 'week') d.setDate(d.getDate() + 7);
  else d.setMonth(d.getMonth() + 1);
  return d.getTime();
}

/**
 * The first instant included in a range. "week" = the last 7 days including today,
 * "month" = from the same day last month, etc. `earliest` is used for "all".
 */
/** Same day of month `months` earlier, clamped to the month's last day (Mar 31 − 1 month = Feb 28/29). */
function monthsBefore(t: number, months: number): Date {
  const d = new Date(startOfDay(t));
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() - months);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d;
}

export function rangeStart(range: TimeRange, now: number, earliest?: number): number {
  const d = new Date(startOfDay(now));
  switch (range) {
    case 'week':
      d.setDate(d.getDate() - 6);
      return d.getTime();
    case 'month': {
      const m = monthsBefore(now, 1);
      m.setDate(m.getDate() + 1);
      return m.getTime();
    }
    case '6months':
      return monthsBefore(now, 6).getTime();
    case 'year':
      return monthsBefore(now, 12).getTime();
    case 'all':
      return earliest != null ? startOfDay(Math.min(earliest, now)) : d.getTime();
  }
}

export function bucketFor(range: TimeRange, spanMs: number): Bucket {
  if (range === 'week' || range === 'month') return range === 'week' ? 'day' : 'week';
  if (range === '6months') return 'week';
  if (range === 'year') return 'month';
  return spanMs <= 120 * DAY ? 'week' : 'month';
}

function inRange<T extends { startedAt: number }>(items: T[], from: number, to: number): T[] {
  return items.filter((s) => s.startedAt >= from && s.startedAt <= to);
}

function earliestSession(sessions: WorkoutSession[]): number | undefined {
  let min: number | undefined;
  for (const s of sessions) if (min == null || s.startedAt < min) min = s.startedAt;
  return min;
}

export interface CountBucket {
  start: number;
  workouts: number;
  sets: number;
  reps: number;
}

/**
 * Workouts, completed sets and reps per time bucket within the range (FR-23, FR-25).
 * When `exerciseId` is given, sets and reps are only counted for that exercise and
 * `workouts` counts only sessions that contained it.
 */
export function activityBuckets(
  sessions: WorkoutSession[],
  range: TimeRange,
  now: number,
  exerciseId?: ID,
): { bucket: Bucket; buckets: CountBucket[] } {
  const done = finishedSessions(sessions);
  const from = rangeStart(range, now, earliestSession(done));
  const bucket = bucketFor(range, now - from);
  const buckets: CountBucket[] = [];
  const index = new Map<number, CountBucket>();
  for (let t = startOf(bucket, from); t <= now; t = nextBucket(bucket, t)) {
    const b = { start: t, workouts: 0, sets: 0, reps: 0 };
    buckets.push(b);
    index.set(t, b);
  }
  for (const s of inRange(done, from, now)) {
    const b = index.get(startOf(bucket, s.startedAt));
    if (!b) continue;
    let sets = 0;
    let reps = 0;
    let contains = false;
    for (const e of s.exercises) {
      if (exerciseId && e.exerciseId !== exerciseId) continue;
      contains = true;
      for (const set of e.sets) {
        if (!isPerformed(set)) continue;
        sets++;
        reps += set.reps ?? 0;
      }
    }
    if (exerciseId && !contains) continue;
    b.workouts++;
    b.sets += sets;
    b.reps += reps;
  }
  return { bucket, buckets };
}

export interface Totals {
  workouts: number;
  sets: number;
  reps: number;
  totalDurationMs: number;
  averageDurationMs: number;
}

export function totals(sessions: WorkoutSession[], range: TimeRange, now: number, exerciseId?: ID): Totals {
  const { buckets } = activityBuckets(sessions, range, now, exerciseId);
  const done = finishedSessions(sessions);
  const from = rangeStart(range, now, earliestSession(done));
  const durations = inRange(done, from, now)
    .filter((s) => !exerciseId || s.exercises.some((e) => e.exerciseId === exerciseId))
    .map((s) => (s.endedAt ?? s.startedAt) - s.startedAt);
  const totalDurationMs = durations.reduce((a, b) => a + b, 0);
  return {
    workouts: buckets.reduce((n, b) => n + b.workouts, 0),
    sets: buckets.reduce((n, b) => n + b.sets, 0),
    reps: buckets.reduce((n, b) => n + b.reps, 0),
    totalDurationMs,
    averageDurationMs: durations.length ? totalDurationMs / durations.length : 0,
  };
}

/** Duration of each finished workout in minutes, oldest first (FR-24). */
export function durationSeries(sessions: WorkoutSession[], range: TimeRange, now: number): Point[] {
  const done = finishedSessions(sessions);
  const from = rangeStart(range, now, earliestSession(done));
  return inRange(done, from, now)
    .map((s) => ({ t: s.startedAt, value: Math.round(((s.endedAt ?? s.startedAt) - s.startedAt) / 60000) }))
    .sort((a, b) => a.t - b.t);
}

export interface ProgressPoint {
  t: number;
  sessionId: ID;
  topSetKg: number;
  e1rmKg: number | null;
}

/**
 * Per-session progress for one exercise (FR-27): the heaviest completed set
 * ("top set") and the best estimated 1RM of the session. Oldest first.
 * Sets with weight 0 (e.g. bodyweight exercises) are ignored.
 */
export function exerciseProgress(sessions: WorkoutSession[], exerciseId: ID): ProgressPoint[] {
  const out: ProgressPoint[] = [];
  for (const s of finishedSessions(sessions)) {
    let top: number | null = null;
    let e1rm: number | null = null;
    for (const e of s.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const set of e.sets) {
        if (!isPerformed(set) || set.weightKg == null || set.weightKg <= 0) continue;
        if (top == null || set.weightKg > top) top = set.weightKg;
        const est = estimateOneRepMax(set.weightKg, set.reps);
        if (est != null && (e1rm == null || est > e1rm)) e1rm = est;
      }
    }
    if (top != null) out.push({ t: s.startedAt, sessionId: s.id, topSetKg: top, e1rmKg: e1rm });
  }
  return out.sort((a, b) => a.t - b.t);
}

export function filterPointsByRange<T extends { t: number }>(points: T[], range: TimeRange, now: number): T[] {
  const from = rangeStart(range, now, points[0]?.t);
  return points.filter((p) => p.t >= from && p.t <= now);
}

/** Parses a YYYY-MM-DD local date to local-midnight ms. */
export function parseLocalDate(date: string): number {
  const [y, m, d] = date.split('-').map((x) => parseInt(x, 10));
  return new Date(y, m - 1, d).getTime();
}

export function toLocalDateString(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function isValidLocalDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  return toLocalDateString(parseLocalDate(date)) === date;
}

/** Bodyweight over time (FR-26). If several entries share a date, the latest edit wins. Oldest first. */
export function bodyweightSeries(entries: BodyweightEntry[], range: TimeRange, now: number): Point[] {
  const byDate = new Map<string, BodyweightEntry>();
  for (const e of entries) {
    if (e.deleted) continue;
    const prev = byDate.get(e.date);
    if (!prev || e.updatedAt > prev.updatedAt) byDate.set(e.date, e);
  }
  const points = [...byDate.values()]
    .map((e) => ({ t: parseLocalDate(e.date), value: e.weightKg }))
    .sort((a, b) => a.t - b.t);
  return filterPointsByRange(points, range, now);
}

/** Exercise ids that have at least one weighted, completed set, most frequently used first. */
export function exercisesWithProgress(sessions: WorkoutSession[]): ID[] {
  const counts = new Map<ID, number>();
  for (const s of finishedSessions(sessions)) {
    const seen = new Set<ID>();
    for (const e of s.exercises) {
      if (seen.has(e.exerciseId)) continue;
      if (e.sets.some((x) => isPerformed(x) && (x.weightKg ?? 0) > 0)) {
        seen.add(e.exerciseId);
        counts.set(e.exerciseId, (counts.get(e.exerciseId) ?? 0) + 1);
      }
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
