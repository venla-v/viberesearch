import { describe, expect, it } from 'vitest';
import {
  bodyweightSeries, buckets, durationSeries, exerciseProgress, rangeStart, trainedExerciseIds, volumeSeries,
  workoutCounts, dateKeyToTime, timeToDateKey,
} from '../stats';
import { DAY, session, set, T0 } from './fixtures';

const now = T0 + 30 * DAY; // Wed 4 Feb 2026
const sessions = [
  session(0, { bench: [set(8, 80), set(8, 80)], squat: [set(5, 100)] }, 60),
  session(2, { bench: [set(8, 82.5)] }, 45),
  session(25, { bench: [set(5, 90), set(5, 90, false)] }, 50),
  session(29, { squat: [set(5, 110), set(5, 110)] }, 70),
  session(-200, { bench: [set(10, 60)] }, 40),
];

describe('ranges and buckets', () => {
  it('computes rolling range starts', () => {
    expect(new Date(rangeStart('week', now)).toISOString()).toBe('2026-01-29T00:00:00.000Z');
    expect(new Date(rangeStart('month', now)).toISOString()).toBe('2026-01-05T00:00:00.000Z');
    expect(new Date(rangeStart('year', now)).toISOString()).toBe('2025-02-05T00:00:00.000Z');
    expect(rangeStart('all', now, T0 - 200 * DAY)).toBe(Date.UTC(2025, 5, 19));
  });
  it('uses days for a week, weeks for months, months for a year', () => {
    expect(buckets('week', now).map((b) => b.unit)).toEqual(Array(7).fill('day'));
    const m = buckets('month', now);
    expect(m.every((b) => b.unit === 'week')).toBe(true);
    expect(m.length).toBe(5);
    const y = buckets('year', now);
    expect(y.every((b) => b.unit === 'month')).toBe(true);
    expect(y.length).toBe(13);
    expect(buckets('all', now, now - 5 * 365 * DAY).every((b) => b.unit === 'year')).toBe(true);
  });
});

describe('statistics', () => {
  it('counts workouts in the selected period', () => {
    expect(workoutCounts(sessions, 'week', now).total).toBe(2);
    expect(workoutCounts(sessions, 'month', now).total).toBe(4);
    expect(workoutCounts(sessions, 'all', now).total).toBe(5);
    const series = workoutCounts(sessions, 'week', now).series;
    expect(series.reduce((a, b) => a + b.value, 0)).toBe(2);
    expect(workoutCounts({}, 'month', now).total).toBe(0);
  });

  it('ignores deleted workouts', () => {
    const del = session(29, {}, 10, { deleted: true });
    expect(workoutCounts([...sessions, del], 'week', now).total).toBe(2);
  });

  it('returns durations over time', () => {
    expect(durationSeries(sessions, 'month', now).map((p) => p.value)).toEqual([60, 45, 50, 70]);
  });

  it('totals completed sets and reps, overall and per exercise', () => {
    const all = volumeSeries(sessions, 'month', now);
    expect(all.totalSets).toBe(7);
    expect(all.totalReps).toBe(8 + 8 + 5 + 8 + 5 + 5 + 5);
    expect(all.sets.reduce((a, b) => a + b.value, 0)).toBe(7);
    const bench = volumeSeries(sessions, 'month', now, 'bench');
    expect(bench.totalSets).toBe(4);
    expect(bench.totalReps).toBe(29);
  });

  it('builds top-set and e1RM progress per exercise', () => {
    const p = exerciseProgress('bench', sessions);
    expect(p.map((x) => x.topSetKg)).toEqual([60, 80, 82.5, 90]);
    expect(p[3].e1rmKg).toBeCloseTo(90 * (1 + 5 / 30));
    expect(p[0].t).toBeLessThan(p[1].t);
  });

  it('lists bodyweight over time in range', () => {
    const entries = [
      { id: 'a', date: '2026-02-01', weightKg: 80, updatedAt: 0 },
      { id: 'b', date: '2026-01-20', weightKg: 81, updatedAt: 0 },
      { id: 'c', date: '2025-01-01', weightKg: 85, updatedAt: 0 },
      { id: 'd', date: '2026-02-02', weightKg: 79, updatedAt: 0, deleted: true },
    ];
    expect(bodyweightSeries(entries, 'month', now).map((p) => p.value)).toEqual([81, 80]);
    expect(bodyweightSeries(entries, 'all', now)).toHaveLength(3);
  });

  it('round-trips date keys', () => {
    expect(timeToDateKey(dateKeyToTime('2026-03-09'))).toBe('2026-03-09');
  });

  it('lists trained exercises by frequency', () => {
    expect(trainedExerciseIds(sessions)).toEqual(['bench', 'squat']);
  });

  it('handles several years of history quickly (NFR-10)', () => {
    const many = Array.from({ length: 1500 }, (_, i) =>
      session(-i, { bench: [set(5, 100), set(5, 100), set(5, 100)], squat: [set(5, 120), set(5, 120)], row: [set(8, 70)] }),
    );
    const start = performance.now();
    workoutCounts(many, 'all', now);
    volumeSeries(many, 'all', now);
    exerciseProgress('bench', many);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
