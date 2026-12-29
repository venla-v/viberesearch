import { finishedWorkouts, performedSets } from './history';
import { estimate1RM } from './oneRM';
import type { BodyweightEntry, Period, TimeRange, Workout } from './types';

/**
 * Statistics computed from stored workout data (TR-5). Every function is a
 * single pass over the workouts in range, so graphs stay fast with years of
 * history (NFR-10). All bucketing uses the device's local calendar.
 */

const DAY = 86_400_000;

export interface Point {
  t: number;
  value: number;
}

/** Start of the selected time range (FR-30), or null for all time. */
export function rangeStart(range: TimeRange, now: number): number | null {
  const d = new Date(now);
  switch (range) {
    case 'week':
      return startOfDay(now) - 6 * DAY;
    case 'month':
      d.setMonth(d.getMonth() - 1);
      return startOfDay(d.getTime()) + DAY;
    case '6months':
      d.setMonth(d.getMonth() - 6);
      return startOfDay(d.getTime()) + DAY;
    case 'year':
      d.setFullYear(d.getFullYear() - 1);
      return startOfDay(d.getTime()) + DAY;
    case 'all':
      return null;
  }
}

export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Monday-based week start (ISO 8601). */
export function startOfPeriod(t: number, period: Period): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  if (period === 'week') {
    const dow = (d.getDay() + 6) % 7; // Mon=0
    d.setDate(d.getDate() - dow);
  } else if (period === 'month') {
    d.setDate(1);
  } else {
    d.setMonth(0, 1);
  }
  return d.getTime();
}

export function nextPeriod(t: number, period: Period): number {
  const d = new Date(t);
  if (period === 'week') d.setDate(d.getDate() + 7);
  else if (period === 'month') d.setMonth(d.getMonth() + 1);
  else d.setFullYear(d.getFullYear() + 1);
  return d.getTime();
}

export function inRange(t: number, range: TimeRange, now: number): boolean {
  const s = rangeStart(range, now);
  return (s == null || t >= s) && t <= now;
}

export function workoutsInRange(workouts: Workout[], range: TimeRange, now: number): Workout[] {
  return finishedWorkouts(workouts)
    .filter((w) => inRange(w.startedAt, range, now))
    .reverse(); // oldest first
}

export interface Bucket {
  start: number;
  count: number;
  sets: number;
  reps: number;
}

/** Sensible default bucket size for a range. */
export function defaultPeriodFor(range: TimeRange): Period {
  if (range === 'week' || range === 'month') return 'week';
  if (range === '6months' || range === 'year') return 'month';
  return 'month';
}

const MAX_BUCKETS = 520;

/**
 * FR-23 / FR-25: workouts, sets and reps per period. Empty periods between the
 * start of the range (or first workout for all-time) and now are included.
 * With exerciseId, sets/reps count only that exercise and `count` counts the
 * workouts in which it was performed.
 */
export function bucketize(
  workouts: Workout[],
  period: Period,
  range: TimeRange,
  now: number,
  exerciseId?: string,
): Bucket[] {
  const list = workoutsInRange(workouts, range, now);
  const rs = rangeStart(range, now);
  const first = rs ?? (list.length > 0 ? list[0].startedAt : now);
  const buckets: Bucket[] = [];
  const index = new Map<number, Bucket>();
  for (let s = startOfPeriod(first, period); s <= now && buckets.length < MAX_BUCKETS; s = nextPeriod(s, period)) {
    const b = { start: s, count: 0, sets: 0, reps: 0 };
    buckets.push(b);
    index.set(s, b);
  }
  for (const w of list) {
    const b = index.get(startOfPeriod(w.startedAt, period));
    if (!b) continue;
    let sets = 0;
    let reps = 0;
    let included = !exerciseId;
    for (const e of w.exercises) {
      if (exerciseId && e.exerciseId !== exerciseId) continue;
      const ps = performedSets(e.sets);
      if (ps.length > 0) included = true;
      sets += ps.length;
      reps += ps.reduce((sum, s) => sum + (s.reps ?? 0), 0);
    }
    if (!included) continue;
    b.count++;
    b.sets += sets;
    b.reps += reps;
  }
  return buckets;
}

export interface Totals {
  workouts: number;
  sets: number;
  reps: number;
  totalDurationSec: number;
  avgDurationSec: number | null;
}

export function totals(workouts: Workout[], range: TimeRange, now: number, exerciseId?: string): Totals {
  const bs = bucketize(workouts, 'year', range, now, exerciseId);
  const list = workoutsInRange(workouts, range, now);
  const dur = list.reduce((s, w) => s + (w.durationSec ?? 0), 0);
  const count = bs.reduce((s, b) => s + b.count, 0);
  return {
    workouts: count,
    sets: bs.reduce((s, b) => s + b.sets, 0),
    reps: bs.reduce((s, b) => s + b.reps, 0),
    totalDurationSec: exerciseId ? 0 : dur,
    avgDurationSec: !exerciseId && list.length > 0 ? dur / list.length : null,
  };
}

/** FR-24: workout duration (minutes) per workout over time. */
export function durationSeries(workouts: Workout[], range: TimeRange, now: number): Point[] {
  return workoutsInRange(workouts, range, now)
    .filter((w) => w.durationSec != null)
    .map((w) => ({ t: w.startedAt, value: (w.durationSec as number) / 60 }));
}

/** FR-26: bodyweight entries in range, oldest first. Latest entry per day wins. */
export function bodyweightSeries(entries: BodyweightEntry[], range: TimeRange, now: number): Point[] {
  const byDay = new Map<string, BodyweightEntry>();
  for (const e of entries) {
    if (e.deletedAt) continue;
    const prev = byDay.get(e.date);
    if (!prev || e.updatedAt > prev.updatedAt) byDay.set(e.date, e);
  }
  return [...byDay.values()]
    .map((e) => ({ t: parseLocalDate(e.date), value: e.weight }))
    .filter((p) => inRange(p.t, range, now))
    .sort((a, b) => a.t - b.t);
}

export function parseLocalDate(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1).getTime();
}

export function toLocalDateString(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface ProgressPoint {
  t: number;
  workoutId: string;
  /** Heaviest weight lifted for ≥1 rep in the session (kg). */
  topSet: number;
  /** Best estimated 1RM in the session (kg), null if no set qualifies. */
  e1rm: number | null;
}

/** FR-27: per-session top-set weight and estimated 1RM for one exercise, oldest first. */
export function exerciseProgress(
  workouts: Workout[],
  exerciseId: string,
  range: TimeRange,
  now: number,
): ProgressPoint[] {
  const out: ProgressPoint[] = [];
  for (const w of workoutsInRange(workouts, range, now)) {
    let top: number | null = null;
    let best: number | null = null;
    for (const e of w.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const s of performedSets(e.sets)) {
        if (s.weight == null || s.weight <= 0 || !s.reps) continue;
        if (top == null || s.weight > top) top = s.weight;
        const est = estimate1RM(s.weight, s.reps);
        if (est != null && (best == null || est > best)) best = est;
      }
    }
    if (top != null) out.push({ t: w.startedAt, workoutId: w.id, topSet: top, e1rm: best });
  }
  return out;
}

/** Exercises the user has actually performed, most frequent first. */
export function performedExerciseIds(workouts: Workout[]): string[] {
  const counts = new Map<string, number>();
  for (const w of finishedWorkouts(workouts)) {
    const seen = new Set<string>();
    for (const e of w.exercises) {
      if (performedSets(e.sets).length > 0) seen.add(e.exerciseId);
    }
    for (const id of seen) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
