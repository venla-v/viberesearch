import { describe, expect, test } from '@jest/globals';
import { Session } from '../types';
import { builtInExercises, searchExercises } from '../library';
import {
  addExercise, addSet, deleteSet, finishWorkout, moveExercise, removeExercise, startWorkout,
  templateFromSession, updateSet, durationMs,
} from '../workout';
import { exerciseHistory, lastPerformance } from '../history';
import { bucketStart, durations, estimated1RM, exerciseProgress, repCounts, setCounts, workoutCounts } from '../stats';
import { linearTrend } from '../predict';
import { formatWeight, fromDisplay, parseNumber } from '../units';
import { mergeChanges, pendingChanges } from '../sync';
import { exportCsv } from '../csv';

const DAY = 86400000;
const NOW = new Date(2026, 11, 28, 12).getTime(); // Mon 28 Dec 2026, local noon

function session(daysAgo: number, exerciseId: string, sets: [number, number, boolean?][], minutes = 60): Session {
  const startedAt = NOW - daysAgo * DAY;
  return {
    id: 's' + daysAgo + exerciseId, updatedAt: startedAt, startedAt, endedAt: startedAt + minutes * 60000,
    exercises: [{ id: 'e' + daysAgo, exerciseId, sets: sets.map(([reps, weightKg, completed = true], i) => ({ id: 'x' + i, reps, weightKg, completed })) }],
  };
}

describe('library', () => {
  test('has 2–5 exercises per muscle group, searchable and filterable', () => {
    const lib = builtInExercises();
    const counts: Record<string, number> = {};
    lib.forEach(e => (counts[e.muscleGroup] = (counts[e.muscleGroup] ?? 0) + 1));
    Object.values(counts).forEach(n => { expect(n).toBeGreaterThanOrEqual(2); expect(n).toBeLessThanOrEqual(5); });
    expect(searchExercises(lib, 'bench').map(e => e.name)).toEqual(['Bench Press']);
    expect(searchExercises(lib, '', 'calves')).toHaveLength(2);
    expect(new Set(lib.map(e => e.id)).size).toBe(lib.length);
  });
});

describe('logging a workout', () => {
  test('empty workout: add, log, edit, delete, reorder, finish', () => {
    let s = startWorkout([], undefined, NOW);
    expect(s.exercises).toHaveLength(0);
    s = addExercise(s, [], 'squat');
    s = addExercise(s, [], 'bench');
    expect(s.exercises[0].sets).toHaveLength(1);
    const se = s.exercises[0];
    s = updateSet(s, se.id, se.sets[0].id, { reps: 5, weightKg: 100, completed: true });
    s = addSet(s, se.id);
    expect(s.exercises[0].sets[1]).toMatchObject({ reps: 5, weightKg: 100, completed: false });
    s = deleteSet(s, se.id, s.exercises[0].sets[1].id);
    expect(s.exercises[0].sets).toHaveLength(1);
    s = moveExercise(s, 0, 1);
    expect(s.exercises.map(e => e.exerciseId)).toEqual(['bench', 'squat']);
    expect(moveExercise(s, 0, -1).exercises).toEqual(s.exercises);
    s = removeExercise(s, s.exercises[0].id);
    expect(s.exercises.map(e => e.exerciseId)).toEqual(['squat']);
    const done = finishWorkout(s, NOW + 45 * 60000);
    expect(done.endedAt).toBe(NOW + 45 * 60000);
    expect(durationMs(done)).toBe(45 * 60000);
  });

  test('invalid set input is sanitised', () => {
    let s = addExercise(startWorkout([], undefined, NOW), [], 'squat');
    const se = s.exercises[0];
    s = updateSet(s, se.id, se.sets[0].id, { reps: NaN, weightKg: -5 });
    expect(s.exercises[0].sets[0]).toMatchObject({ reps: 0, weightKg: 0 });
  });

  test('template start uses planned sets and targets when no history', () => {
    const s = startWorkout([], { id: 't', updatedAt: 0, name: 'A', exercises: [{ exerciseId: 'squat', plannedSets: 3, targetReps: 5, targetWeightKg: 60 }] }, NOW);
    expect(s.templateId).toBe('t');
    expect(s.exercises[0].sets).toHaveLength(3);
    expect(s.exercises[0].sets[0]).toMatchObject({ reps: 5, weightKg: 60, completed: false });
  });

  test('template from session keeps order and set counts', () => {
    const t = templateFromSession(session(1, 'squat', [[5, 100], [5, 100]]), 'Legs', NOW);
    expect(t.exercises).toEqual([{ exerciseId: 'squat', plannedSets: 2 }]);
  });
});

describe('history and previous results', () => {
  const hist = [
    session(10, 'squat', [[5, 90], [5, 90]]),
    session(3, 'squat', [[5, 100], [4, 100], [3, 100, false]]),
    { ...session(1, 'squat', [[5, 200]]), deleted: true },
    { ...session(0, 'squat', [[5, 300]]), endedAt: undefined },
  ];

  test('last performance is the newest finished, non-deleted session; only completed sets', () => {
    const last = lastPerformance(hist, 'squat')!;
    expect(last.sets.map(s => [s.reps, s.weightKg])).toEqual([[5, 100], [4, 100]]);
    expect(lastPerformance(hist, 'bench')).toBeUndefined();
    expect(exerciseHistory(hist, 'squat')).toHaveLength(2);
  });

  test('adding an exercise pre-fills from last time', () => {
    const s = addExercise(startWorkout(hist, undefined, NOW), hist, 'squat');
    expect(s.exercises[0].sets.map(x => [x.reps, x.weightKg, x.completed])).toEqual([[5, 100, false], [4, 100, false]]);
  });

  test('planned sets beyond last time repeat the last set', () => {
    const s = startWorkout(hist, { id: 't', updatedAt: 0, name: 'A', exercises: [{ exerciseId: 'squat', plannedSets: 3 }] }, NOW);
    expect(s.exercises[0].sets.map(x => x.reps)).toEqual([5, 4, 4]);
  });
});

describe('statistics', () => {
  const hist = [
    session(0, 'squat', [[5, 100], [5, 100]], 50),
    session(1, 'bench', [[8, 60, true], [8, 60, false]], 40),
    session(8, 'squat', [[5, 95]], 70),
    session(40, 'squat', [[5, 90]], 60),
  ];

  test('estimated 1RM (Epley)', () => {
    expect(estimated1RM(100, 1)).toBe(100);
    expect(estimated1RM(100, 10)).toBeCloseTo(133.33, 1);
    expect(estimated1RM(100, 0)).toBe(0);
  });

  test('weeks start on Monday', () => {
    const sunday = new Date(2026, 11, 27, 18).getTime();
    expect(new Date(bucketStart(sunday, 'week')).getDay()).toBe(1);
    expect(new Date(bucketStart(sunday, 'week')).getDate()).toBe(21);
  });

  test('workout counts per range with empty buckets', () => {
    const week = workoutCounts(hist, 'week', NOW);
    expect(week.reduce((a, p) => a + p.y, 0)).toBe(2);
    expect(week.length).toBeGreaterThanOrEqual(7);
    expect(workoutCounts(hist, 'month', NOW).reduce((a, p) => a + p.y, 0)).toBe(3);
    expect(workoutCounts(hist, 'all', NOW).reduce((a, p) => a + p.y, 0)).toBe(4);
  });

  test('sets and reps count completed sets, overall and per exercise', () => {
    const sum = (ps: { y: number }[]) => ps.reduce((a, p) => a + p.y, 0);
    expect(sum(setCounts(hist, 'all', undefined, NOW))).toBe(5);
    expect(sum(setCounts(hist, 'all', 'squat', NOW))).toBe(4);
    expect(sum(repCounts(hist, 'all', 'bench', NOW))).toBe(8);
  });

  test('durations in minutes, oldest first', () => {
    expect(durations(hist, 'month', NOW).map(p => p.y)).toEqual([70, 40, 50]);
  });

  test('exercise progress: top set and e1RM per session', () => {
    const p = exerciseProgress([...hist, session(2, 'squat', [[10, 80], [3, 90]])], 'squat', 'all', NOW);
    expect(p.map(x => x.topSet)).toEqual([90, 95, 90, 100]);
    expect(p[2].e1rm).toBeCloseTo(80 * (1 + 10 / 30), 5);
  });
});

describe('prediction', () => {
  const pts = (n: number, gapDays: number) =>
    Array.from({ length: n }, (_, i) => ({ x: NOW - (n - 1 - i) * gapDays * DAY, y: 100 + i * 2.5 }));

  test('needs enough sessions over enough time', () => {
    expect(linearTrend(pts(3, 7), NOW)).toBeNull();
    expect(linearTrend(pts(5, 1), NOW)).toBeNull(); // 5 sessions but only 4 days
    expect(linearTrend([], NOW)).toBeNull();
  });

  test('projects a fitted trend line forward', () => {
    const p = linearTrend(pts(6, 7), NOW)!;
    expect(p.perWeek).toBeCloseTo(2.5, 5);
    expect(p.points[0].y).toBeCloseTo(112.5, 5);
    expect(p.points[p.points.length - 1].x).toBeCloseTo(NOW + 56 * DAY, -3);
    expect(p.points[p.points.length - 1].y).toBeCloseTo(112.5 + 20, 5);
  });

  test('never projects below zero', () => {
    const down = Array.from({ length: 5 }, (_, i) => ({ x: NOW - (4 - i) * 7 * DAY, y: 20 - i * 5 }));
    expect(Math.min(...linearTrend(down, NOW)!.points.map(p => p.y))).toBe(0);
  });
});

describe('units', () => {
  test('converts and formats', () => {
    expect(formatWeight(100, 'kg')).toBe('100');
    expect(formatWeight(100, 'lb')).toBe('220.5');
    expect(fromDisplay(220.462262, 'lb')).toBeCloseTo(100, 5);
    expect(parseNumber('82,5')).toBe(82.5);
    expect(parseNumber('')).toBeNaN();
  });
});

describe('sync merge', () => {
  const base = { exercises: builtInExercises(), templates: [], sessions: [], bodyweights: [], settings: { unit: 'kg' as const } };

  test('pending changes skip built-ins and old records', () => {
    const data = { ...base, bodyweights: [{ id: 'b1', updatedAt: 5, date: '2026-01-01', weightKg: 80 }, { id: 'b2', updatedAt: 50, date: '2026-01-02', weightKg: 81 }] };
    expect(pendingChanges(data, 10)).toEqual({ bodyweights: [data.bodyweights[1]] });
    expect(pendingChanges(data).exercises).toBeUndefined();
  });

  test('last write wins per record; tombstones propagate; ties keep local', () => {
    const data = { ...base, bodyweights: [
      { id: 'a', updatedAt: 10, date: '2026-01-01', weightKg: 80 },
      { id: 'b', updatedAt: 10, date: '2026-01-02', weightKg: 81 },
      { id: 'c', updatedAt: 30, date: '2026-01-03', weightKg: 82 },
    ] };
    const merged = mergeChanges(data, { bodyweights: [
      { id: 'a', updatedAt: 20, deleted: true },
      { id: 'b', updatedAt: 10, weightKg: 99 } as any,
      { id: 'c', updatedAt: 25, weightKg: 1 } as any,
      { id: 'd', updatedAt: 5, date: '2026-01-04', weightKg: 83 } as any,
    ] });
    const byId = Object.fromEntries(merged.bodyweights.map(b => [b.id, b]));
    expect(byId.a.deleted).toBe(true);
    expect(byId.b.weightKg).toBe(81);
    expect(byId.c.weightKg).toBe(82);
    expect(byId.d.weightKg).toBe(83);
  });
});

describe('csv export', () => {
  test('one row per set, escapes names, uses unit', () => {
    const data = {
      exercises: [{ id: 'q', name: 'Squat, "back"', muscleGroup: 'quads' as const, builtIn: false, updatedAt: 0 }],
      templates: [], settings: { unit: 'lb' as const },
      sessions: [session(1, 'q', [[5, 100], [5, 100, false]])],
      bodyweights: [{ id: 'b', updatedAt: 0, date: '2026-12-01', weightKg: 80 }],
    };
    const lines = exportCsv(data).split('\n');
    expect(lines[0]).toContain('weight_lb');
    expect(lines).toHaveLength(4);
    expect(lines[1]).toContain('"Squat, ""back"""');
    expect(lines[1]).toContain(',220.5,true,');
    expect(lines[3]).toMatch(/^bodyweight,2026-12-01/);
  });
});
