import { describe, expect, it } from 'vitest';
import {
  bodyweightSeries, durationSeries, exerciseProgress, granularityFor, rangeStart, setsAndReps, startOfWeek, workoutCounts,
} from '../stats';
import { DAY, NOW, set, workout } from './helpers';

const workouts = [
  workout(0, { squat: [set(5, 100), set(5, 100)], bench: [set(8, 60)] }),
  workout(2, { squat: [set(5, 95), set(3, 90, false)] }),
  workout(20, { bench: [set(10, 55)] }),
  workout(200, { squat: [set(5, 80)] }),
  workout(1, { squat: [set(5, 999)] }, { endedAt: undefined }), // unfinished: ignored
];

describe('statistics', () => {
  it('picks a sensible bucket size per range', () => {
    expect(granularityFor('week')).toBe('day');
    expect(granularityFor('month')).toBe('week');
    expect(granularityFor('year')).toBe('month');
  });

  it('counts workouts per period with empty buckets kept', () => {
    const week = workoutCounts(workouts, 'week', NOW);
    expect(week.total).toBe(2);
    expect(week.buckets).toHaveLength(7);
    expect(week.buckets.map((b) => b.value)).toEqual([0, 0, 0, 0, 1, 0, 1]);
    expect(workoutCounts(workouts, 'month', NOW).total).toBe(3);
    expect(workoutCounts(workouts, 'year', NOW).total).toBe(4);
    expect(workoutCounts(workouts, 'all', NOW).total).toBe(4);
    expect(workoutCounts([], 'all', NOW).total).toBe(0);
  });

  it('weeks start on Monday', () => {
    expect(new Date(startOfWeek(NOW)).getDay()).toBe(1);
    expect(new Date(startOfWeek(NOW - DAY)).getDay()).toBe(1); // Sunday belongs to the previous week
  });

  it('range starts are inclusive of today', () => {
    expect(rangeStart('week', NOW)).toBe(new Date(2026, 5, 9).getTime());
  });

  it('lists workout durations in minutes, oldest first', () => {
    expect(durationSeries(workouts, 'month', NOW).map((p) => p.value)).toEqual([60, 60, 60]);
  });

  it('totals completed sets and reps, overall and per exercise', () => {
    const all = setsAndReps(workouts, 'month', NOW);
    expect(all.totalSets).toBe(5);
    expect(all.totalReps).toBe(33);
    const squat = setsAndReps(workouts, 'month', NOW, 'squat');
    expect(squat).toMatchObject({ totalSets: 3, totalReps: 15 });
    expect(squat.buckets.reduce((a, b) => a + b.value.sets, 0)).toBe(3);
  });

  it('tracks top set and estimated 1RM per session', () => {
    const p = exerciseProgress(workouts, 'squat', 'all', NOW);
    expect(p.map((x) => x.topSetKg)).toEqual([80, 95, 100]);
    expect(p[2].e1rmKg).toBeCloseTo(116.67, 2);
  });

  it('shows bodyweight within the range', () => {
    const entries = [
      { id: '1', date: '2026-06-14', weightKg: 80, updatedAt: 0 },
      { id: '2', date: '2025-01-01', weightKg: 85, updatedAt: 0 },
      { id: '3', date: '2026-06-01', weightKg: 81, updatedAt: 0 },
    ];
    expect(bodyweightSeries(entries, 'month', NOW).map((p) => p.value)).toEqual([81, 80]);
    expect(bodyweightSeries(entries, 'all', NOW).map((p) => p.value)).toEqual([85, 81, 80]);
  });

  it('stays fast with years of history', () => {
    const many = Array.from({ length: 1500 }, (_, i) =>
      workout(i, { squat: [set(5, 100), set(5, 100), set(5, 100)], bench: [set(8, 60), set(8, 60)] }));
    const t = performance.now();
    workoutCounts(many, 'all', NOW);
    setsAndReps(many, 'all', NOW);
    exerciseProgress(many, 'squat', 'all', NOW);
    expect(performance.now() - t).toBeLessThan(200);
  });
});
