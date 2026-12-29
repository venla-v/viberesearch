import { describe, expect, it } from 'vitest';
import {
  activityBuckets,
  bodyweightSeries,
  durationSeries,
  exerciseProgress,
  exercisesWithProgress,
  filterPointsByRange,
  isValidLocalDate,
  rangeStart,
  startOfWeek,
  totals,
} from '../stats';
import { at, session, set } from './fixtures';

const now = at(2026, 6, 30, 20);

describe('time ranges', () => {
  it('computes range starts', () => {
    expect(rangeStart('week', now)).toBe(at(2026, 6, 24, 0));
    expect(rangeStart('month', now)).toBe(at(2026, 5, 31, 0));
    expect(rangeStart('6months', now)).toBe(at(2025, 12, 30, 0));
    expect(rangeStart('year', now)).toBe(at(2025, 6, 30, 0));
    expect(rangeStart('all', now, at(2024, 2, 3, 10))).toBe(at(2024, 2, 3, 0));
  });
  it('clamps month ranges at month ends', () => {
    // 31 March: one month back is 28 Feb (2026 is not a leap year), so the range starts 1 March.
    expect(rangeStart('month', at(2026, 3, 31, 12))).toBe(at(2026, 3, 1, 0));
    expect(rangeStart('6months', at(2026, 8, 31, 12))).toBe(at(2026, 2, 28, 0));
    expect(rangeStart('year', at(2028, 2, 29, 12))).toBe(at(2027, 2, 28, 0));
  });
  it('starts weeks on Monday', () => {
    // 2026-07-01 is a Wednesday.
    expect(startOfWeek(at(2026, 7, 1, 12))).toBe(at(2026, 6, 29, 0));
  });
  it('validates local dates', () => {
    expect(isValidLocalDate('2026-02-28')).toBe(true);
    expect(isValidLocalDate('2026-02-30')).toBe(false);
    expect(isValidLocalDate('26-2-1')).toBe(false);
  });
});

describe('activity statistics (FR-23, FR-25)', () => {
  const sessions = [
    session(at(2026, 6, 29), [['bench', [set(8, 60), set(8, 60)]], ['squat', [set(5, 100), set(5, 100, false)]]]),
    session(at(2026, 6, 26), [['squat', [set(5, 100)]]]),
    session(at(2026, 6, 10), [['bench', [set(10, 50)]]]),
    session(at(2026, 1, 10), [['bench', [set(10, 50)]]]),
    session(at(2026, 6, 28), [['bench', [set(10, 50)]]], { deleted: true }),
  ];

  it('counts workouts per period for the selected range', () => {
    expect(totals(sessions, 'week', now).workouts).toBe(2);
    expect(totals(sessions, 'month', now).workouts).toBe(3);
    expect(totals(sessions, 'year', now).workouts).toBe(4);
    const { bucket, buckets } = activityBuckets(sessions, 'week', now);
    expect(bucket).toBe('day');
    expect(buckets).toHaveLength(7);
    expect(buckets.map((b) => b.workouts)).toEqual([0, 0, 1, 0, 0, 1, 0]);
  });

  it('totals completed sets and reps overall and per exercise', () => {
    expect(totals(sessions, 'week', now)).toMatchObject({ sets: 4, reps: 26 });
    expect(totals(sessions, 'week', now, 'bench')).toMatchObject({ workouts: 1, sets: 2, reps: 16 });
    expect(totals(sessions, 'week', now, 'squat')).toMatchObject({ workouts: 2, sets: 2, reps: 10 });
  });

  it('uses monthly buckets for the year view', () => {
    const { bucket, buckets } = activityBuckets(sessions, 'year', now);
    expect(bucket).toBe('month');
    expect(buckets.length).toBe(13);
    expect(buckets.reduce((n, b) => n + b.workouts, 0)).toBe(4);
  });

  it('reports workout durations over time (FR-24)', () => {
    const d = durationSeries(sessions, 'month', now);
    expect(d.map((p) => p.value)).toEqual([60, 60, 60]);
    expect(d[0].t).toBeLessThan(d[2].t);
    expect(totals(sessions, 'month', now).averageDurationMs).toBe(60 * 60 * 1000);
  });
});

describe('exercise progress (FR-27)', () => {
  const sessions = [
    session(at(2026, 6, 1), [['bench', [set(5, 80), set(8, 75)]]]),
    session(at(2026, 6, 8), [['bench', [set(3, 85), set(10, 70)]]]),
    session(at(2026, 6, 15), [['bench', [set(5, 90, false), set(1, 0)]]]),
    session(at(2026, 6, 15), [['pullup', [set(10, 0)]]]),
  ];

  it('returns top-set weight and best e1RM per session, oldest first', () => {
    const p = exerciseProgress(sessions, 'bench');
    expect(p).toHaveLength(2);
    expect(p[0].topSetKg).toBe(80);
    expect(p[0].e1rmKg).toBeCloseTo(Math.max(80 * (1 + 5 / 30), 75 * (1 + 8 / 30)), 6);
    expect(p[1].topSetKg).toBe(85);
    expect(p[1].e1rmKg).toBeCloseTo(Math.max(85 * 1.1, 70 * (1 + 10 / 30)), 6);
  });

  it('filters points by range and lists exercises with weighted data', () => {
    const p = exerciseProgress(sessions, 'bench');
    expect(filterPointsByRange(p, 'week', at(2026, 6, 10))).toHaveLength(1);
    expect(exercisesWithProgress(sessions)).toEqual(['bench']);
  });
});

describe('bodyweight (FR-26)', () => {
  it('returns one point per date, newest edit winning, within the range', () => {
    const entries = [
      { id: '1', date: '2026-06-01', weightKg: 80, updatedAt: 1 },
      { id: '2', date: '2026-06-01', weightKg: 79.5, updatedAt: 2 },
      { id: '3', date: '2026-06-20', weightKg: 79, updatedAt: 3 },
      { id: '4', date: '2026-06-25', weightKg: 70, updatedAt: 4, deleted: true },
      { id: '5', date: '2025-01-01', weightKg: 85, updatedAt: 5 },
    ];
    expect(bodyweightSeries(entries, 'month', now).map((p) => p.value)).toEqual([79.5, 79]);
    expect(bodyweightSeries(entries, 'all', now).map((p) => p.value)).toEqual([85, 79.5, 79]);
  });
});
