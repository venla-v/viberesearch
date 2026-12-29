import { isCountable, liveSessions, summarizeSets } from './history';
import type { BodyweightEntry, Session } from './types';
import { durationMs } from './workout';

export const RANGES = ['week', 'month', '6months', 'year', 'all'] as const;
export type Range = (typeof RANGES)[number];

export interface Point {
  t: number;
  value: number;
}

export interface Bucket {
  start: number;
  end: number;
  /** Granularity of the bucket, so the UI can format its label. */
  unit: 'day' | 'week' | 'month' | 'year';
}

export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Monday-based week start. */
export function startOfWeek(t: number): number {
  const d = new Date(startOfDay(t));
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dow);
  return d.getTime();
}

export function startOfMonth(t: number): number {
  const d = new Date(startOfDay(t));
  d.setDate(1);
  return d.getTime();
}

function addUnit(t: number, unit: Bucket['unit'], n = 1): number {
  const d = new Date(t);
  if (unit === 'day') d.setDate(d.getDate() + n);
  else if (unit === 'week') d.setDate(d.getDate() + 7 * n);
  else if (unit === 'month') d.setMonth(d.getMonth() + n);
  else d.setFullYear(d.getFullYear() + n);
  return d.getTime();
}

/** Start of the selected time range (rolling window ending today). For 'all', the first data point. */
export function rangeStart(range: Range, now: number, firstDataAt?: number): number {
  const today = startOfDay(now);
  switch (range) {
    case 'week':
      return addUnit(today, 'day', -6);
    case 'month':
      return addUnit(addUnit(today, 'month', -1), 'day', 1);
    case '6months':
      return addUnit(addUnit(today, 'month', -6), 'day', 1);
    case 'year':
      return addUnit(addUnit(today, 'year', -1), 'day', 1);
    case 'all':
      return startOfDay(Math.min(firstDataAt ?? today, today));
  }
}

export function inRange(t: number, range: Range, now: number, firstDataAt?: number): boolean {
  return t >= rangeStart(range, now, firstDataAt) && t <= now;
}

/** Buckets for bar charts: days for a week, weeks for a month or 6 months, months beyond that. */
export function buckets(range: Range, now: number, firstDataAt?: number): Bucket[] {
  const start = rangeStart(range, now, firstDataAt);
  let unit: Bucket['unit'];
  let cursor: number;
  if (range === 'week') {
    unit = 'day';
    cursor = start;
  } else if (range === 'month' || range === '6months') {
    unit = 'week';
    cursor = startOfWeek(start);
  } else {
    const months = (new Date(now).getFullYear() - new Date(start).getFullYear()) * 12 + new Date(now).getMonth() - new Date(start).getMonth();
    unit = months > 36 ? 'year' : 'month';
    cursor = unit === 'year' ? new Date(new Date(start).getFullYear(), 0, 1).getTime() : startOfMonth(start);
  }
  const out: Bucket[] = [];
  while (cursor <= now) {
    const end = addUnit(cursor, unit);
    out.push({ start: cursor, end, unit });
    cursor = end;
  }
  return out;
}

function firstSessionAt(sessions: Session[]): number | undefined {
  return sessions.length ? Math.min(...sessions.map((s) => s.startedAt)) : undefined;
}

export interface BucketValue extends Bucket {
  value: number;
}

/** FR-23: number of workouts in the period, total and per bucket. */
export function workoutCounts(input: Record<string, Session> | Session[], range: Range, now: number) {
  const sessions = liveSessions(input);
  const first = firstSessionAt(sessions);
  const start = rangeStart(range, now, first);
  const inside = sessions.filter((s) => s.startedAt >= start && s.startedAt <= now);
  const series: BucketValue[] = buckets(range, now, first).map((b) => ({
    ...b,
    value: inside.filter((s) => s.startedAt >= b.start && s.startedAt < b.end).length,
  }));
  return { total: inside.length, series };
}

/** FR-24: duration of each workout in minutes, oldest first. */
export function durationSeries(input: Record<string, Session> | Session[], range: Range, now: number): Point[] {
  const sessions = liveSessions(input);
  const start = rangeStart(range, now, firstSessionAt(sessions));
  return sessions
    .filter((s) => s.startedAt >= start && s.startedAt <= now)
    .map((s) => ({ t: s.startedAt, value: Math.round(durationMs(s) / 60000) }))
    .sort((a, b) => a.t - b.t);
}

/** FR-25: completed sets and reps per bucket, overall or for one exercise. */
export function volumeSeries(input: Record<string, Session> | Session[], range: Range, now: number, exerciseId?: string | null) {
  const sessions = liveSessions(input);
  const first = firstSessionAt(sessions);
  const bs = buckets(range, now, first);
  const sets = bs.map((b) => ({ ...b, value: 0 }));
  const reps = bs.map((b) => ({ ...b, value: 0 }));
  let totalSets = 0;
  let totalReps = 0;
  const start = rangeStart(range, now, first);
  for (const s of sessions) {
    if (s.startedAt < start || s.startedAt > now) continue;
    const i = bs.findIndex((b) => s.startedAt >= b.start && s.startedAt < b.end);
    for (const e of s.exercises) {
      if (exerciseId && e.exerciseId !== exerciseId) continue;
      for (const set of e.sets) {
        if (!isCountable(set)) continue;
        totalSets++;
        totalReps += set.reps ?? 0;
        if (i >= 0) {
          sets[i].value++;
          reps[i].value += set.reps ?? 0;
        }
      }
    }
  }
  return { totalSets, totalReps, sets, reps };
}

export interface ProgressPoint {
  t: number;
  topSetKg: number;
  e1rmKg: number | null;
}

/** FR-27: per-session top-set weight and best estimated 1RM for one exercise, oldest first. */
export function exerciseProgress(exerciseId: string, input: Record<string, Session> | Session[]): ProgressPoint[] {
  const out: ProgressPoint[] = [];
  for (const s of liveSessions(input)) {
    const sets = s.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets.filter(isCountable));
    if (!sets.length) continue;
    const sum = summarizeSets(sets);
    out.push({ t: s.startedAt, topSetKg: sum.topSetKg, e1rmKg: sum.bestE1RMKg });
  }
  return out.sort((a, b) => a.t - b.t);
}

export function filterRange<T extends { t: number }>(points: T[], range: Range, now: number): T[] {
  if (!points.length) return points;
  const start = rangeStart(range, now, points[0].t);
  return points.filter((p) => p.t >= start && p.t <= now);
}

export function dateKeyToTime(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
}

export function timeToDateKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** FR-26: bodyweight over time, oldest first. */
export function bodyweightSeries(entries: Record<string, BodyweightEntry> | BodyweightEntry[], range: Range, now: number): Point[] {
  const list = (Array.isArray(entries) ? entries : Object.values(entries)).filter((e) => !e.deleted);
  const points = list.map((e) => ({ t: dateKeyToTime(e.date), value: e.weightKg })).sort((a, b) => a.t - b.t);
  return filterRange(points, range, now);
}

/** IDs of exercises the user has logged completed sets for, most frequent first. */
export function trainedExerciseIds(input: Record<string, Session> | Session[]): string[] {
  const counts = new Map<string, number>();
  for (const s of liveSessions(input))
    for (const e of s.exercises) if (e.sets.some(isCountable)) counts.set(e.exerciseId, (counts.get(e.exerciseId) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
