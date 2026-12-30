import { Session, WorkoutSet } from './types';
import { exerciseHistory, finishedSessions } from './history';

export type Range = 'week' | 'month' | '6months' | 'year' | 'all';
export const RANGES: Range[] = ['week', 'month', '6months', 'year', 'all'];
export type Bucket = 'day' | 'week' | 'month';

const DAY = 86400000;

export function rangeStart(range: Range, now = Date.now()): number {
  const d = new Date(now);
  switch (range) {
    case 'week': return now - 7 * DAY;
    case 'month': return new Date(d.getFullYear(), d.getMonth() - 1, d.getDate()).getTime();
    case '6months': return new Date(d.getFullYear(), d.getMonth() - 6, d.getDate()).getTime();
    case 'year': return new Date(d.getFullYear() - 1, d.getMonth(), d.getDate()).getTime();
    case 'all': return -Infinity;
  }
}

export const bucketFor = (range: Range): Bucket =>
  range === 'week' ? 'day' : range === 'month' || range === '6months' ? 'week' : 'month';

/** Start (local time) of the bucket containing t. Weeks start on Monday. */
export function bucketStart(t: number, bucket: Bucket): number {
  const d = new Date(t);
  if (bucket === 'month') return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (bucket === 'week') day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return day.getTime();
}

function nextBucket(t: number, bucket: Bucket): number {
  const d = new Date(t);
  if (bucket === 'month') return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (bucket === 'week' ? 7 : 1)).getTime();
}

export interface Point { x: number; y: number }

/** Sum a per-session value into time buckets covering the range, including empty buckets. */
export function bucketed(sessions: Session[], range: Range, value: (s: Session) => number, now = Date.now()): Point[] {
  const list = finishedSessions(sessions);
  const bucket = bucketFor(range);
  const from = rangeStart(range, now);
  const inRange = list.filter(s => s.startedAt >= from && s.startedAt <= now);
  const first = range === 'all' ? Math.min(now, ...inRange.map(s => s.startedAt)) : from;
  const sums = new Map<number, number>();
  for (const s of inRange) {
    const k = bucketStart(s.startedAt, bucket);
    sums.set(k, (sums.get(k) ?? 0) + value(s));
  }
  const out: Point[] = [];
  for (let k = bucketStart(first, bucket); k <= now; k = nextBucket(k, bucket)) out.push({ x: k, y: sums.get(k) ?? 0 });
  return out;
}

const completed = (s: Session, exerciseId?: string): WorkoutSet[] =>
  s.exercises.filter(e => !exerciseId || e.exerciseId === exerciseId).flatMap(e => e.sets.filter(x => x.completed));

/** FR-23 */
export const workoutCounts = (sessions: Session[], range: Range, now = Date.now()) =>
  bucketed(sessions, range, () => 1, now);

/** FR-25: totals over time, overall or for one exercise. */
export const setCounts = (sessions: Session[], range: Range, exerciseId?: string, now = Date.now()) =>
  bucketed(sessions, range, s => completed(s, exerciseId).length, now);
export const repCounts = (sessions: Session[], range: Range, exerciseId?: string, now = Date.now()) =>
  bucketed(sessions, range, s => completed(s, exerciseId).reduce((n, x) => n + x.reps, 0), now);

/** FR-24: one point per session, duration in minutes. */
export function durations(sessions: Session[], range: Range, now = Date.now()): Point[] {
  const from = rangeStart(range, now);
  return finishedSessions(sessions)
    .filter(s => s.startedAt >= from)
    .map(s => ({ x: s.startedAt, y: Math.round((s.endedAt! - s.startedAt) / 60000) }))
    .reverse();
}

/** Epley formula; a single rep is the 1RM itself. */
export function estimated1RM(weightKg: number, reps: number): number {
  if (reps <= 0 || weightKg <= 0) return 0;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

export interface ProgressPoint { x: number; topSet: number; e1rm: number }

/** FR-27: per session, heaviest completed weight and best estimated 1RM, oldest first. */
export function exerciseProgress(sessions: Session[], exerciseId: string, range: Range = 'all', now = Date.now()): ProgressPoint[] {
  const from = rangeStart(range, now);
  return exerciseHistory(sessions, exerciseId)
    .filter(p => p.date >= from)
    .map(p => ({
      x: p.date,
      topSet: Math.max(...p.sets.map(s => s.weightKg)),
      e1rm: Math.max(...p.sets.map(s => estimated1RM(s.weightKg, s.reps))),
    }))
    .filter(p => p.topSet > 0)
    .reverse();
}
