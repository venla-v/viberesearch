import type { Session } from '../types';
import { estimate1RM } from './oneRm';

export type Range = 'week' | 'month' | '6m' | 'year' | 'all';
export type Bucket = 'day' | 'week' | 'month';
export type Point = { t: number; value: number };

const DAY = 86400000;
const RANGE_DAYS: Record<Exclude<Range, 'all'>, number> = { week: 7, month: 30, '6m': 182, year: 365 };

export const rangeStart = (range: Range, now: number) => (range === 'all' ? 0 : now - RANGE_DAYS[range] * DAY);

const inRange = (sessions: Session[], range: Range, now: number) => {
  const from = rangeStart(range, now);
  return sessions.filter((s) => !s.deleted && s.startedAt >= from && s.startedAt <= now).sort((a, b) => a.startedAt - b.startedAt);
};

/** Start of the local day / Monday-based week / month containing t. */
function bucketStart(t: number, b: Bucket) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  if (b === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (b === 'month') d.setDate(1);
  return d.getTime();
}
function nextBucket(t: number, b: Bucket) {
  const d = new Date(t);
  if (b === 'day') d.setDate(d.getDate() + 1);
  if (b === 'week') d.setDate(d.getDate() + 7);
  if (b === 'month') d.setMonth(d.getMonth() + 1);
  return d.getTime();
}

/** FR-23: number of workouts per bucket across the range, empty buckets included. */
export function workoutCounts(sessions: Session[], bucket: Bucket, range: Range, now: number): { start: number; value: number }[] {
  const list = inRange(sessions, range, now);
  const from = range === 'all' ? (list[0]?.startedAt ?? now) : rangeStart(range, now);
  const out: { start: number; value: number }[] = [];
  for (let b = bucketStart(from, bucket); b <= now; b = nextBucket(b, bucket)) out.push({ start: b, value: 0 });
  for (const s of list) {
    const k = bucketStart(s.startedAt, bucket);
    const slot = out.find((o) => o.start === k);
    if (slot) slot.value++;
  }
  return out;
}

/** FR-24: minutes per workout. */
export const durationSeries = (sessions: Session[], range: Range, now: number): Point[] =>
  inRange(sessions, range, now)
    .filter((s) => s.endedAt)
    .map((s) => ({ t: s.startedAt, value: Math.round((s.endedAt! - s.startedAt) / 60000) }));

/** FR-25: completed sets and reps per workout, overall or for one exercise. */
export const volumeSeries = (sessions: Session[], range: Range, now: number, exerciseId?: string) =>
  inRange(sessions, range, now).flatMap((s) => {
    const sets = s.exercises.filter((e) => !exerciseId || e.exerciseId === exerciseId).flatMap((e) => e.sets.filter((x) => x.completed));
    return sets.length ? [{ t: s.startedAt, sets: sets.length, reps: sets.reduce((a, x) => a + x.reps, 0) }] : [];
  });

/** FR-27: heaviest completed set and best estimated 1RM per workout for one exercise. */
export const progressSeries = (sessions: Session[], exerciseId: string, range: Range, now: number) =>
  inRange(sessions, range, now).flatMap((s) => {
    const sets = s.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets.filter((x) => x.completed && x.reps > 0 && x.weight > 0));
    if (!sets.length) return [];
    return [{ t: s.startedAt, topSet: Math.max(...sets.map((x) => x.weight)), e1rm: Math.max(...sets.map((x) => estimate1RM(x.weight, x.reps))) }];
  });
