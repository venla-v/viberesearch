import { finished } from './history';
import { DAY } from './strength';
import type { Session } from './types';

export type Range = 'week' | 'month' | '6 months' | 'year' | 'all';
export const RANGES: Range[] = ['week', 'month', '6 months', 'year', 'all'];
const RANGE_DAYS: Record<Range, number> = { week: 7, month: 30, '6 months': 182, year: 365, all: Infinity };

export const rangeStart = (range: Range, now = Date.now()) => now - RANGE_DAYS[range] * DAY;

export const inRange = <T extends { t: number }>(points: T[], range: Range, now = Date.now()) =>
  points.filter((p) => p.t >= rangeStart(range, now));

export type Period = 'week' | 'month' | 'year';

// Start of the local calendar week (Monday), month or year containing t.
export function periodStart(t: number, period: Period): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  if (period === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (period === 'month') d.setDate(1);
  if (period === 'year') d.setMonth(0, 1);
  return d.getTime();
}

function nextPeriod(t: number, period: Period): number {
  const d = new Date(t);
  if (period === 'week') d.setDate(d.getDate() + 7);
  if (period === 'month') d.setMonth(d.getMonth() + 1);
  if (period === 'year') d.setFullYear(d.getFullYear() + 1);
  return d.getTime();
}

// Workouts per calendar week / month / year, including empty periods, newest last (FR-23).
export function workoutsPerPeriod(sessions: Session[], period: Period, count: number, now = Date.now()) {
  const done = finished(sessions);
  let start = periodStart(now, period);
  const buckets: { t: number; v: number }[] = [];
  for (let i = 0; i < count; i++) {
    const end = nextPeriod(start, period);
    buckets.unshift({ t: start, v: done.filter((s) => s.startedAt >= start && s.startedAt < end).length });
    start = periodStart(start - 1, period);
  }
  return buckets;
}

// Duration in minutes per finished workout, oldest first (FR-24).
export const durationSeries = (sessions: Session[]) =>
  finished(sessions).reverse().map((s) => ({ t: s.startedAt, v: Math.round((s.endedAt! - s.startedAt) / 60000) }));

// Sets and reps per workout, optionally for one exercise only (FR-25).
export function volumeSeries(sessions: Session[], exerciseId?: string) {
  return finished(sessions)
    .reverse()
    .map((s) => {
      const sets = s.exercises.filter((e) => !exerciseId || e.exerciseId === exerciseId).flatMap((e) => e.sets);
      return { t: s.startedAt, sets: sets.length, reps: sets.reduce((a, x) => a + x.reps, 0) };
    })
    .filter((p) => p.sets > 0);
}

export const totals = (series: { sets: number; reps: number }[]) =>
  series.reduce((a, p) => ({ sets: a.sets + p.sets, reps: a.reps + p.reps }), { sets: 0, reps: 0 });
