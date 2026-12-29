import { estimateOneRepMax } from './oneRepMax';
import type { BodyweightEntry, WorkoutDetail, WorkoutSet } from './types';

/** Time ranges selectable in every graph (FR-30). */
export type TimeRange = 'week' | 'month' | '6months' | 'year' | 'all';
export const TIME_RANGES: TimeRange[] = ['week', 'month', '6months', 'year', 'all'];

export type BucketSize = 'day' | 'week' | 'month' | 'year';

export interface Bucket {
  /** Bucket start, epoch ms (local time). */
  start: number;
  size: BucketSize;
}

export interface SeriesPoint {
  t: number;
  value: number;
}

const DAY = 24 * 60 * 60 * 1000;

export function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Weeks start on Monday (ISO 8601). */
export function startOfWeek(ts: number): number {
  const d = new Date(startOfDay(ts));
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dow);
  return d.getTime();
}

export function startOfMonth(ts: number): number {
  const d = new Date(startOfDay(ts));
  d.setDate(1);
  return d.getTime();
}

export function startOfYear(ts: number): number {
  const d = new Date(startOfMonth(ts));
  d.setMonth(0);
  return d.getTime();
}

function startOf(size: BucketSize, ts: number): number {
  switch (size) {
    case 'day':
      return startOfDay(ts);
    case 'week':
      return startOfWeek(ts);
    case 'month':
      return startOfMonth(ts);
    case 'year':
      return startOfYear(ts);
  }
}

function addBucket(size: BucketSize, ts: number): number {
  const d = new Date(ts);
  switch (size) {
    case 'day':
      d.setDate(d.getDate() + 1);
      break;
    case 'week':
      d.setDate(d.getDate() + 7);
      break;
    case 'month':
      d.setMonth(d.getMonth() + 1);
      break;
    case 'year':
      d.setFullYear(d.getFullYear() + 1);
      break;
  }
  return d.getTime();
}

/** Start of the selected range (inclusive), or null for "all time". */
export function rangeStart(range: TimeRange, now: number): number | null {
  const d = new Date(startOfDay(now));
  switch (range) {
    case 'week':
      return d.getTime() - 6 * DAY;
    case 'month':
      d.setMonth(d.getMonth() - 1);
      return d.getTime() + DAY;
    case '6months':
      d.setMonth(d.getMonth() - 6);
      return d.getTime() + DAY;
    case 'year':
      d.setFullYear(d.getFullYear() - 1);
      return d.getTime() + DAY;
    case 'all':
      return null;
  }
}

export function inRange(ts: number, range: TimeRange, now: number): boolean {
  const start = rangeStart(range, now);
  return (start === null || ts >= start) && ts <= now;
}

/** Bucket size used for aggregated charts in each range. */
export function bucketSizeFor(range: TimeRange, firstTs: number | null, now: number): BucketSize {
  switch (range) {
    case 'week':
      return 'day';
    case 'month':
    case '6months':
      return 'week';
    case 'year':
      return 'month';
    case 'all':
      return firstTs !== null && now - firstTs > 3 * 365 * DAY ? 'year' : 'month';
  }
}

/** All buckets from the start of the range (or the first data point for "all") up to now. */
export function buckets(range: TimeRange, now: number, firstTs: number | null): Bucket[] {
  const size = bucketSizeFor(range, firstTs, now);
  const start = rangeStart(range, now) ?? firstTs ?? now;
  const result: Bucket[] = [];
  for (let b = startOf(size, start); b <= now; b = addBucket(size, b)) {
    result.push({ start: b, size });
  }
  return result;
}

function aggregate<T>(
  items: T[],
  ts: (item: T) => number,
  value: (item: T) => number,
  range: TimeRange,
  now: number,
): Array<Bucket & { value: number }> {
  const filtered = items.filter((i) => inRange(ts(i), range, now));
  const first = filtered.length ? Math.min(...filtered.map(ts)) : null;
  const bs = buckets(range, now, first).map((b) => ({ ...b, value: 0 }));
  if (!bs.length) return bs;
  for (const item of filtered) {
    const t = ts(item);
    // Buckets are sorted; find the last bucket starting at or before t.
    let idx = bs.length - 1;
    while (idx > 0 && bs[idx]!.start > t) idx--;
    bs[idx]!.value += value(item);
  }
  return bs;
}

export function finishedOnly(workouts: WorkoutDetail[]): WorkoutDetail[] {
  return workouts.filter((w) => w.status === 'finished' && w.endedAt !== null);
}

/** FR-23: number of workouts in the selected period, total and per bucket. */
export function workoutCounts(workouts: WorkoutDetail[], range: TimeRange, now: number) {
  const done = finishedOnly(workouts);
  const series = aggregate(done, (w) => w.startedAt, () => 1, range, now);
  return { total: series.reduce((s, b) => s + b.value, 0), series };
}

export function durationMinutes(w: { startedAt: number; endedAt: number | null }): number {
  return w.endedAt === null ? 0 : Math.max(0, Math.round((w.endedAt - w.startedAt) / 60000));
}

/** FR-24: duration of each workout over time, in minutes. */
export function durationSeries(workouts: WorkoutDetail[], range: TimeRange, now: number) {
  const series: SeriesPoint[] = finishedOnly(workouts)
    .filter((w) => inRange(w.startedAt, range, now))
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((w) => ({ t: w.startedAt, value: durationMinutes(w) }));
  const avg = series.length ? Math.round(series.reduce((s, p) => s + p.value, 0) / series.length) : 0;
  return { series, averageMinutes: avg };
}

function completedSets(w: WorkoutDetail, exerciseId?: string): WorkoutSet[] {
  return w.exercises
    .filter((e) => (exerciseId ? e.exerciseId === exerciseId : true))
    .flatMap((e) => e.sets.filter((s) => s.completed));
}

/** FR-25: completed sets and reps over time, overall or for one exercise. */
export function volumeSeries(workouts: WorkoutDetail[], range: TimeRange, now: number, exerciseId?: string) {
  const done = finishedOnly(workouts);
  const sets = aggregate(done, (w) => w.startedAt, (w) => completedSets(w, exerciseId).length, range, now);
  const reps = aggregate(
    done,
    (w) => w.startedAt,
    (w) => completedSets(w, exerciseId).reduce((s, set) => s + set.reps, 0),
    range,
    now,
  );
  return {
    totalSets: sets.reduce((s, b) => s + b.value, 0),
    totalReps: reps.reduce((s, b) => s + b.value, 0),
    sets,
    reps,
  };
}

export interface ExerciseSessionPoint {
  t: number;
  workoutId: string;
  /** Heaviest completed set weight in the session. */
  topSetKg: number;
  /** Best estimated 1RM in the session, or null if no set had 1–12 reps. */
  e1rmKg: number | null;
}

/** FR-27: per-session top-set weight and estimated 1RM for one exercise (all time, sorted). */
export function exerciseSessions(workouts: WorkoutDetail[], exerciseId: string): ExerciseSessionPoint[] {
  const points: ExerciseSessionPoint[] = [];
  for (const w of finishedOnly(workouts)) {
    const sets = completedSets(w, exerciseId).filter((s) => s.reps > 0);
    if (!sets.length) continue;
    const topSetKg = Math.max(...sets.map((s) => s.weightKg));
    const e1rms = sets.map((s) => estimateOneRepMax(s.weightKg, s.reps)).filter((v): v is number => v !== null);
    points.push({ t: w.startedAt, workoutId: w.id, topSetKg, e1rmKg: e1rms.length ? Math.max(...e1rms) : null });
  }
  return points.sort((a, b) => a.t - b.t);
}

export function exerciseProgress(workouts: WorkoutDetail[], exerciseId: string, range: TimeRange, now: number) {
  const sessions = exerciseSessions(workouts, exerciseId).filter((p) => inRange(p.t, range, now));
  return {
    topSet: sessions.map((p) => ({ t: p.t, value: p.topSetKg })),
    e1rm: sessions.filter((p) => p.e1rmKg !== null).map((p) => ({ t: p.t, value: p.e1rmKg as number })),
  };
}

/** FR-26: bodyweight over time. */
export function bodyweightSeries(entries: BodyweightEntry[], range: TimeRange, now: number): SeriesPoint[] {
  return entries
    .map((e) => ({ t: dateToTs(e.date), value: e.weightKg }))
    .filter((p) => inRange(p.t, range, now))
    .sort((a, b) => a.t - b.t);
}

/** YYYY-MM-DD in local time. */
export function tsToDate(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function dateToTs(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1).getTime();
}

export interface PersonalBests {
  maxWeightKg: number;
  maxReps: number;
  maxE1rmKg: number;
}

/** Best values across the given completed sets. */
export function personalBests(sets: Array<{ weightKg: number; reps: number }>): PersonalBests {
  let maxWeightKg = 0;
  let maxReps = 0;
  let maxE1rmKg = 0;
  for (const s of sets) {
    if (s.reps <= 0) continue;
    maxWeightKg = Math.max(maxWeightKg, s.weightKg);
    maxReps = Math.max(maxReps, s.reps);
    maxE1rmKg = Math.max(maxE1rmKg, estimateOneRepMax(s.weightKg, s.reps) ?? 0);
  }
  return { maxWeightKg, maxReps, maxE1rmKg };
}

export type RecordKind = 'weight' | 'reps' | 'e1rm';

/**
 * FR-20: which previous bests a completed set beats. Returns nothing when there's no history,
 * because a first-ever set isn't meaningful as a "record".
 */
export function beatsPersonalBest(set: { weightKg: number; reps: number }, previous: PersonalBests | null): RecordKind[] {
  if (!previous || (previous.maxWeightKg === 0 && previous.maxReps === 0) || set.reps <= 0) return [];
  const kinds: RecordKind[] = [];
  if (set.weightKg > previous.maxWeightKg) kinds.push('weight');
  if (set.reps > previous.maxReps) kinds.push('reps');
  const e = estimateOneRepMax(set.weightKg, set.reps);
  if (e !== null && previous.maxE1rmKg > 0 && e > previous.maxE1rmKg + 1e-9) kinds.push('e1rm');
  return kinds;
}
