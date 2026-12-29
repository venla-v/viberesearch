import { describe, expect, it } from 'vitest';
import { estimateOneRepMax } from '../oneRm';
import {
  bodyweightSeries,
  exerciseProgress,
  exercisesWithProgress,
  filterPointsToRange,
  makeBuckets,
  rangeStart,
  setsAndReps,
  totalsInRange,
  workoutCounts,
  workoutDurations,
} from '../stats';
import { byId, DAY, set, T0, workout } from './helpers';

const BENCH = 'bi-bench-press';
const SQUAT = 'bi-squat';
const NOW = T0 + 12 * 3600 * 1000; // Monday 5 Jan 2026 22:00 UTC

describe('estimated 1RM (Epley)', () => {
  it('equals the weight for a single rep', () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
  });
  it('applies w * (1 + reps / 30)', () => {
    expect(estimateOneRepMax(100, 5)).toBeCloseTo(116.667, 3);
    expect(estimateOneRepMax(60, 10)).toBeCloseTo(80, 6);
  });
  it('returns null for missing, zero, or unreliable input', () => {
    expect(estimateOneRepMax(null, 5)).toBeNull();
    expect(estimateOneRepMax(100, null)).toBeNull();
    expect(estimateOneRepMax(0, 5)).toBeNull();
    expect(estimateOneRepMax(100, 0)).toBeNull();
    expect(estimateOneRepMax(100, 16)).toBeNull();
    expect(estimateOneRepMax(Number.NaN, 5)).toBeNull();
  });
});

describe('time ranges and buckets (FR-30)', () => {
  it('week has 7 daily buckets ending today', () => {
    const b = makeBuckets('week', NOW);
    expect(b).toHaveLength(7);
    expect(b.every((x) => x.size === 'day')).toBe(true);
    expect(b[6]!.start).toBe(Date.UTC(2026, 0, 5));
  });

  it('month uses weekly buckets, year monthly buckets', () => {
    expect(makeBuckets('month', NOW).every((x) => x.size === 'week')).toBe(true);
    const year = makeBuckets('year', NOW);
    expect(year.every((x) => x.size === 'month')).toBe(true);
    expect(year.length).toBeGreaterThanOrEqual(12);
    expect(year.length).toBeLessThanOrEqual(13);
  });

  it('all time starts at the earliest data and picks a sensible bucket size', () => {
    expect(rangeStart('all', NOW, NOW - 400 * DAY)).toBe(Date.UTC(2024, 11, 1));
    expect(makeBuckets('all', NOW, NOW - 30 * DAY)[0]!.size).toBe('week');
    expect(makeBuckets('all', NOW, NOW - 400 * DAY)[0]!.size).toBe('month');
    expect(makeBuckets('all', NOW, NOW - 5 * 366 * DAY)[0]!.size).toBe('year');
  });

  it('buckets are contiguous', () => {
    const b = makeBuckets('6months', NOW);
    for (let i = 1; i < b.length; i++) expect(b[i]!.start).toBe(b[i - 1]!.end);
  });
});

describe('workout counts and durations (FR-23, FR-24)', () => {
  const h = byId([
    workout(T0 - 1 * DAY, [{ exerciseId: BENCH, sets: [set(5, 60)] }], { durationMin: 50 }),
    workout(T0 - 1 * DAY + 3600000 * 3, [{ exerciseId: BENCH, sets: [set(5, 60)] }], { durationMin: 30 }),
    workout(T0 - 3 * DAY, [{ exerciseId: SQUAT, sets: [set(5, 100)] }], { durationMin: 70 }),
    workout(T0 - 20 * DAY, [{ exerciseId: SQUAT, sets: [set(5, 100)] }], { durationMin: 40 }),
    { ...workout(T0, [{ exerciseId: SQUAT, sets: [set(5, 100)] }]), endedAt: null }, // in progress: ignored
  ]);

  it('counts workouts per day for the week', () => {
    const counts = workoutCounts(h, 'week', NOW);
    expect(counts.reduce((n, c) => n + c.value, 0)).toBe(3);
    expect(counts[5]!.value).toBe(2); // yesterday
    expect(counts[3]!.value).toBe(1);
  });

  it('counts workouts over the month', () => {
    expect(workoutCounts(h, 'month', NOW).reduce((n, c) => n + c.value, 0)).toBe(4);
  });

  it('lists durations in minutes in chronological order', () => {
    expect(workoutDurations(h, 'month', NOW).map((p) => p.value)).toEqual([40, 70, 50, 30]);
  });

  it('computes totals', () => {
    const t = totalsInRange(h, 'month', NOW);
    expect(t).toMatchObject({ workouts: 4, sets: 4, reps: 20, totalDurationMin: 190, averageDurationMin: 48 });
    expect(totalsInRange(h, 'month', NOW, SQUAT).workouts).toBe(2);
  });
});

describe('sets and reps (FR-25)', () => {
  const h = byId([
    workout(T0 - DAY, [
      { exerciseId: BENCH, sets: [set(8, 60), set(8, 60), set(6, 60, false)] },
      { exerciseId: SQUAT, sets: [set(5, 100)] },
    ]),
  ]);

  it('totals completed sets and reps overall', () => {
    const v = setsAndReps(h, 'week', NOW);
    expect(v.reduce((n, b) => n + b.sets, 0)).toBe(3);
    expect(v.reduce((n, b) => n + b.reps, 0)).toBe(21);
  });

  it('totals per exercise', () => {
    const v = setsAndReps(h, 'week', NOW, BENCH);
    expect(v.reduce((n, b) => n + b.sets, 0)).toBe(2);
    expect(v.reduce((n, b) => n + b.reps, 0)).toBe(16);
  });
});

describe('exercise progress (FR-27)', () => {
  const h = byId([
    workout(T0 - 7 * DAY, [{ exerciseId: BENCH, sets: [set(10, 60), set(5, 70)] }]),
    workout(T0 - 14 * DAY, [{ exerciseId: BENCH, sets: [set(5, 65), set(1, 200, false)] }]),
    workout(T0, [{ exerciseId: BENCH, sets: [set(12, 0)] }]), // unweighted: skipped
  ]);

  it('gives top-set weight and best e1RM per session, chronologically', () => {
    const p = exerciseProgress(h, BENCH);
    expect(p).toHaveLength(2);
    expect(p[0]).toMatchObject({ topSet: 65 });
    expect(p[0]!.e1rm).toBeCloseTo(65 * (1 + 5 / 30), 6);
    expect(p[1]!.topSet).toBe(70);
    expect(p[1]!.e1rm).toBeCloseTo(81.6667, 3); // 70*(1+5/30)=81.67 > 60*(1+10/30)=80
  });

  it('filters points to a range', () => {
    const p = exerciseProgress(h, BENCH);
    expect(filterPointsToRange(p, 'week', NOW)).toHaveLength(0);
    expect(filterPointsToRange(p, 'week', T0 - 6 * DAY)).toHaveLength(1);
    expect(filterPointsToRange(p, 'all', NOW)).toHaveLength(2);
  });

  it('lists exercises with progress data by frequency', () => {
    const extra = byId([...Object.values(h), workout(T0 - DAY, [{ exerciseId: SQUAT, sets: [set(5, 100)] }])]);
    expect(exercisesWithProgress(extra)).toEqual([BENCH, SQUAT]);
  });
});

describe('bodyweight (FR-26)', () => {
  it('returns entries sorted by date and ignores invalid dates', () => {
    const s = bodyweightSeries({
      a: { id: 'a', date: '2026-01-03', weight: 80, updatedAt: 0 },
      b: { id: 'b', date: '2026-01-01', weight: 81, updatedAt: 0 },
      c: { id: 'c', date: 'not-a-date', weight: 1, updatedAt: 0 },
    });
    expect(s.map((p) => p.value)).toEqual([81, 80]);
  });
});

describe('performance with years of history (NFR-10)', () => {
  it('computes statistics for 5 years of workouts quickly', () => {
    const list = [];
    for (let i = 0; i < 5 * 200; i++) {
      list.push(
        workout(NOW - i * 1.8 * DAY - DAY, [
          { exerciseId: BENCH, sets: [set(8, 60 + (i % 20)), set(8, 60), set(8, 60)] },
          { exerciseId: SQUAT, sets: [set(5, 100), set(5, 100), set(5, 100)] },
          { exerciseId: 'bi-deadlift', sets: [set(5, 120), set(5, 120)] },
        ]),
      );
    }
    const h = byId(list);
    const start = performance.now();
    workoutCounts(h, 'all', NOW);
    setsAndReps(h, 'all', NOW);
    setsAndReps(h, 'year', NOW, BENCH);
    exerciseProgress(h, BENCH);
    workoutDurations(h, 'all', NOW);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
