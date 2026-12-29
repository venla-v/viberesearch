import { describe, expect, it } from 'vitest';
import {
  bodyweightSeries,
  bucketUnitFor,
  durationSeries,
  exerciseProgress,
  loggedExerciseIds,
  makeBuckets,
  rangeStart,
  setsAndReps,
  startOfWeek,
  timeToDateKey,
  workoutCounts,
} from '../stats';
import type { BodyweightEntry } from '../types';
import { DAY, NOW, session, set } from './fixtures';

const sessions = [
  session('y', NOW - 400 * DAY, [{ exerciseId: 'bench', sets: [set(5, 50)] }]),
  session('m', NOW - 20 * DAY, [{ exerciseId: 'bench', sets: [set(5, 60), set(5, 60)] }], {
    endedAt: NOW - 20 * DAY + 30 * 60000,
  }),
  session('w1', NOW - 3 * DAY, [
    { exerciseId: 'bench', sets: [set(5, 70)] },
    { exerciseId: 'squat', sets: [set(5, 100), set(5, 100), set(3, 0, false)] },
  ]),
  session('w2', NOW - 1 * DAY, [{ exerciseId: 'squat', sets: [set(8, 90)] }], { endedAt: NOW - DAY + 90 * 60000 }),
  session('del', NOW - 1 * DAY, [{ exerciseId: 'squat', sets: [set(8, 90)] }], { deleted: true }),
];

describe('time ranges and buckets', () => {
  it('chooses bucket units per range', () => {
    expect(bucketUnitFor('week')).toBe('day');
    expect(bucketUnitFor('month')).toBe('week');
    expect(bucketUnitFor('year')).toBe('month');
  });
  it('week range has 7 daily buckets ending today', () => {
    const b = makeBuckets('week', NOW, undefined, () => 0);
    expect(b).toHaveLength(7);
    expect(timeToDateKey(b[6].start)).toBe('2026-06-17');
  });
  it('weeks start on Monday', () => {
    expect(new Date(startOfWeek(NOW)).getDay()).toBe(1);
  });
  it('all-time range starts at earliest data', () => {
    expect(rangeStart('all', NOW, NOW - 400 * DAY)).toBeLessThanOrEqual(NOW - 400 * DAY);
  });
});

describe('statistics', () => {
  it('counts workouts per period (FR-23)', () => {
    expect(workoutCounts(sessions, 'week', NOW).total).toBe(2);
    expect(workoutCounts(sessions, 'month', NOW).total).toBe(3);
    expect(workoutCounts(sessions, 'year', NOW).total).toBe(3);
    const all = workoutCounts(sessions, 'all', NOW);
    expect(all.total).toBe(4);
    expect(all.buckets.reduce((a, b) => a + b.value, 0)).toBe(4);
  });

  it('reports durations over time (FR-24)', () => {
    const d = durationSeries(sessions, 'month', NOW);
    expect(d.points.map((p) => p.minutes)).toEqual([30, 60, 90]);
    expect(d.averageMinutes).toBe(60);
  });

  it('totals sets and reps overall and per exercise, counting only completed sets (FR-25)', () => {
    expect(setsAndReps(sessions, 'week', NOW, null).totals).toEqual({ sets: 4, reps: 23 });
    expect(setsAndReps(sessions, 'week', NOW, 'squat').totals).toEqual({ sets: 3, reps: 18 });
    expect(setsAndReps(sessions, 'all', NOW, 'bench').totals).toEqual({ sets: 4, reps: 20 });
  });

  it('builds bodyweight series, latest entry per date wins (FR-26)', () => {
    const entries: BodyweightEntry[] = [
      { id: '1', date: '2026-06-10', weightKg: 80, createdAt: 1, updatedAt: 1 },
      { id: '2', date: '2026-06-10', weightKg: 79.5, createdAt: 2, updatedAt: 2 },
      { id: '3', date: '2026-06-15', weightKg: 79, createdAt: 3, updatedAt: 3 },
      { id: '4', date: '2026-06-16', weightKg: 99, createdAt: 3, updatedAt: 3, deleted: true },
      { id: '5', date: '2025-01-01', weightKg: 85, createdAt: 3, updatedAt: 3 },
    ];
    expect(bodyweightSeries(entries, 'month', NOW).map((p) => p.value)).toEqual([79.5, 79]);
    expect(bodyweightSeries(entries, 'all', NOW)).toHaveLength(3);
  });

  it('builds exercise progress as top-set weight and e1RM (FR-27)', () => {
    const p = exerciseProgress(sessions, 'bench', 'all', NOW);
    expect(p.map((x) => x.topSetKg)).toEqual([50, 60, 70]);
    expect(p[2].e1rmKg).toBeCloseTo(70 * (1 + 5 / 30), 6);
    expect(exerciseProgress(sessions, 'bench', 'month', NOW)).toHaveLength(2);
  });

  it('lists logged exercises by frequency', () => {
    expect(loggedExerciseIds(sessions)).toEqual(['bench', 'squat']);
  });

  it('handles several years of history quickly (NFR-10)', () => {
    const many = Array.from({ length: 1500 }, (_, i) =>
      session(`s${i}`, NOW - i * DAY, [
        { exerciseId: 'bench', sets: [set(5, 60 + (i % 10)), set(5, 60), set(5, 60)] },
        { exerciseId: 'squat', sets: [set(5, 100), set(5, 100), set(5, 100)] },
      ]),
    );
    const t0 = performance.now();
    workoutCounts(many, 'all', NOW);
    setsAndReps(many, 'all', NOW, null);
    durationSeries(many, 'all', NOW);
    exerciseProgress(many, 'bench', 'all', NOW);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});
