import { describe, expect, it } from 'vitest';

import { bodyweightCsv, workoutsCsv } from './csv';
import { exerciseHistory, lastPerformance, prefillSets } from './history';
import { BUILT_IN, searchExercises } from './library';
import { durationSeries, periodStart, totals, volumeSeries, workoutsPerPeriod } from './stats';
import { DAY, estimate1RM, linearTrend, personalBests, progressPoints } from './strength';
import { applyChanges, localChanges, mergeById } from './sync';
import type { BodyweightEntry, DataState, Session, WorkoutSet } from './types';
import { formatWeight, fromDisplay, parseNumber, toDisplay } from './units';
import {
  addExercise, addSet, deleteSet, finishSession, move, moveExercise, removeExercise, sessionToTemplate,
  startSession, unfinishedSetCount, updateSet,
} from './workout';

const T0 = new Date('2026-03-02T10:00:00').getTime(); // a Monday
const set = (reps: number, weight: number, done = true): WorkoutSet => ({ id: Math.random().toString(36), reps, weight, done });
const session = (id: string, day: number, exercises: Session['exercises'], minutes = 60): Session => ({
  id, name: 'W', startedAt: T0 + day * DAY, endedAt: T0 + day * DAY + minutes * 60000, updatedAt: 1, exercises,
});
const SQUAT = 'b-squat';
const BENCH = 'b-bench-press';

describe('library', () => {
  it('has 2–5 exercises per muscle group with unique ids', () => {
    const counts: Record<string, number> = {};
    BUILT_IN.forEach((e) => (counts[e.muscle] = (counts[e.muscle] ?? 0) + 1));
    Object.values(counts).forEach((c) => {
      expect(c).toBeGreaterThanOrEqual(2);
      expect(c).toBeLessThanOrEqual(5);
    });
    expect(new Set(BUILT_IN.map((e) => e.id)).size).toBe(BUILT_IN.length);
  });
  it('searches by name and filters by muscle', () => {
    expect(searchExercises(BUILT_IN, 'press').map((e) => e.name)).toContain('Bench Press');
    expect(searchExercises(BUILT_IN, 'press', 'Legs').map((e) => e.name)).toEqual(['Leg Press']);
    expect(searchExercises([...BUILT_IN, { ...BUILT_IN[0], id: 'x', deleted: true }], 'bench')).toHaveLength(1);
  });
});

describe('logging a workout', () => {
  const history = [session('a', 0, [{ exerciseId: SQUAT, sets: [set(5, 100), set(5, 105)] }])];

  it('starts from a template and pre-fills from the last result', () => {
    const tpl = { id: 't', name: 'Legs', updatedAt: 0, items: [{ exerciseId: SQUAT }, { exerciseId: BENCH, sets: 3, reps: 10, weight: 40 }] };
    const s = startSession(tpl, history, T0 + 7 * DAY);
    expect(s.templateId).toBe('t');
    expect(s.exercises[0].sets.map((x) => [x.reps, x.weight, x.done])).toEqual([[5, 100, false], [5, 105, false]]);
    expect(s.exercises[1].sets.map((x) => [x.reps, x.weight])).toEqual([[10, 40], [10, 40], [10, 40]]);
  });

  it('adds, edits, completes, deletes and reorders', () => {
    let s = startSession(null, history);
    expect(s.exercises).toHaveLength(0);
    s = addExercise(s, SQUAT, history);
    s = addExercise(s, BENCH, history);
    expect(s.exercises[1].sets).toHaveLength(1); // no history: one blank set
    s = addSet(s, 0);
    expect(s.exercises[0].sets[2]).toMatchObject({ reps: 5, weight: 105, done: false }); // copies previous set
    const id = s.exercises[0].sets[0].id;
    s = updateSet(s, 0, id, { reps: 6, done: true });
    expect(s.exercises[0].sets[0]).toMatchObject({ reps: 6, weight: 100, done: true });
    s = deleteSet(s, 0, s.exercises[0].sets[1].id);
    expect(s.exercises[0].sets).toHaveLength(2);
    s = moveExercise(s, 1, -1);
    expect(s.exercises.map((e) => e.exerciseId)).toEqual([BENCH, SQUAT]);
    expect(moveExercise(s, 0, -1).exercises).toEqual(s.exercises);
    s = removeExercise(s, 0);
    expect(s.exercises.map((e) => e.exerciseId)).toEqual([SQUAT]);
    expect(unfinishedSetCount(s)).toBe(1);
  });

  it('finishing keeps completed sets only and records the end time', () => {
    let s = addExercise(addExercise(startSession(null, [], T0), SQUAT, history), BENCH, []);
    s = updateSet(s, 0, s.exercises[0].sets[0].id, { done: true });
    const f = finishSession(s, T0 + 45 * 60000);
    expect(f.endedAt).toBe(T0 + 45 * 60000);
    expect(f.exercises).toHaveLength(1);
    expect(f.exercises[0].sets).toHaveLength(1);
  });

  it('saves a workout as a template', () => {
    const tpl = sessionToTemplate(history[0], 'Mine');
    expect(tpl.items).toEqual([{ exerciseId: SQUAT, sets: 2 }]);
  });

  it('move is a no-op out of bounds', () => {
    expect(move([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
    expect(move([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
  });
});

describe('history and previous results', () => {
  const sessions = [
    session('old', 0, [{ exerciseId: SQUAT, sets: [set(5, 90)] }]),
    session('new', 3, [{ exerciseId: BENCH, sets: [set(8, 60)] }]),
    session('mid', 2, [{ exerciseId: SQUAT, sets: [set(5, 95), set(4, 95)] }]),
    { ...session('gone', 4, [{ exerciseId: SQUAT, sets: [set(1, 200)] }]), deleted: true },
    { ...session('active', 5, [{ exerciseId: SQUAT, sets: [set(1, 300)] }]), endedAt: undefined },
  ];
  it('finds the latest finished, non-deleted performance', () => {
    expect(lastPerformance(sessions, SQUAT)?.session.id).toBe('mid');
    expect(lastPerformance(sessions, SQUAT, T0 + 2 * DAY)?.session.id).toBe('old');
    expect(lastPerformance(sessions, 'nope')).toBeNull();
  });
  it('pre-fills: planned count wins, previous values win over targets', () => {
    const prev = [set(5, 95), set(4, 95)];
    expect(prefillSets(prev).map((s) => s.reps)).toEqual([5, 4]);
    expect(prefillSets(prev, { exerciseId: SQUAT, sets: 3, reps: 10 }).map((s) => s.reps)).toEqual([5, 4, 4]);
    expect(prefillSets([], { exerciseId: SQUAT }).map((s) => [s.reps, s.weight])).toEqual([[8, 0]]);
  });
  it('lists a single exercise history newest first', () => {
    expect(exerciseHistory(sessions, SQUAT).map((h) => h.session.id)).toEqual(['mid', 'old']);
  });
});

describe('estimated 1RM and progress', () => {
  it('uses Epley', () => {
    expect(estimate1RM(100, 1)).toBe(100);
    expect(estimate1RM(100, 10)).toBeCloseTo(133.33, 2);
    expect(estimate1RM(100, 0)).toBe(0);
    expect(estimate1RM(0, 5)).toBe(0);
  });
  it('builds top-set and e1RM points per session, oldest first', () => {
    const sessions = [
      session('b', 7, [{ exerciseId: SQUAT, sets: [set(3, 110), set(10, 80)] }]),
      session('a', 0, [{ exerciseId: SQUAT, sets: [set(5, 100)] }]),
    ];
    const p = progressPoints(sessions, SQUAT);
    expect(p.map((x) => x.topSet)).toEqual([100, 110]);
    expect(p[1].e1rm).toBeCloseTo(121, 6); // 110×3 (121) beats 80×10 (106.7)
    expect(personalBests(sessions, SQUAT)).toMatchObject({ weight: 110 });
    expect(personalBests(sessions, SQUAT, 'b').weight).toBe(100);
  });
});

describe('prediction', () => {
  const pts = (n: number, gapDays: number, perWeek: number) =>
    Array.from({ length: n }, (_, i) => ({ t: T0 + i * gapDays * DAY, v: 100 + (perWeek / 7) * i * gapDays }));
  it('needs enough sessions over enough time', () => {
    expect(linearTrend(pts(3, 10, 2), 28)).toBeNull();
    expect(linearTrend(pts(10, 1, 2), 28)).toBeNull(); // 10 sessions but only 9 days
    expect(linearTrend(pts(4, 7, 2), 28)).not.toBeNull();
  });
  it('fits a straight line and projects it forward', () => {
    const p = linearTrend(pts(6, 7, 2.5), 28)!;
    expect(p.perWeek).toBeCloseTo(2.5, 6);
    expect(p.future).toHaveLength(5);
    expect(p.future[0].v).toBeCloseTo(112.5, 6);
    expect(p.future[4].v).toBeCloseTo(122.5, 6);
    expect(p.future[4].t - p.future[0].t).toBe(28 * DAY);
  });
  it('never predicts negative weight', () => {
    const p = linearTrend(pts(4, 7, -50), 70)!;
    expect(Math.min(...p.future.map((x) => x.v))).toBe(0);
  });
});

describe('statistics', () => {
  const sessions = [
    session('a', 0, [{ exerciseId: SQUAT, sets: [set(5, 100), set(5, 100)] }], 50),
    session('b', 2, [{ exerciseId: BENCH, sets: [set(8, 60)] }, { exerciseId: SQUAT, sets: [set(3, 120)] }], 70),
    session('c', 8, [{ exerciseId: BENCH, sets: [set(10, 50)] }], 40),
  ];
  it('counts workouts per week including empty weeks', () => {
    const buckets = workoutsPerPeriod(sessions, 'week', 3, T0 + 9 * DAY);
    expect(buckets.map((b) => b.v)).toEqual([0, 2, 1]);
    expect(buckets[1].t).toBe(periodStart(T0, 'week'));
    expect(workoutsPerPeriod(sessions, 'month', 1, T0 + 9 * DAY)[0].v).toBe(3);
  });
  it('week starts on Monday', () => {
    const sunday = new Date('2026-03-08T12:00:00').getTime();
    expect(new Date(periodStart(sunday, 'week')).getDate()).toBe(2);
  });
  it('reports durations and volume', () => {
    expect(durationSeries(sessions).map((d) => d.v)).toEqual([50, 70, 40]);
    expect(totals(volumeSeries(sessions))).toEqual({ sets: 5, reps: 31 });
    expect(volumeSeries(sessions, SQUAT).map((p) => [p.sets, p.reps])).toEqual([[2, 10], [1, 3]]);
  });
});

describe('units', () => {
  it('converts and parses', () => {
    expect(toDisplay(100, 'lb')).toBe(220.5);
    expect(toDisplay(fromDisplay(225, 'lb'), 'lb')).toBe(225);
    expect(formatWeight(60, 'kg')).toBe('60 kg');
    expect(parseNumber('62,5')).toBe(62.5);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('-3')).toBeNull();
  });
});

describe('csv export', () => {
  it('writes one row per set and escapes text', () => {
    const s = { ...session('a', 0, [{ exerciseId: SQUAT, sets: [set(5, 100), set(5, 102.5)] }]), name: 'Leg, day', notes: '=cmd' };
    const csv = workoutsCsv([s], BUILT_IN).trim().split('\n');
    expect(csv).toHaveLength(3);
    expect(csv[1]).toContain('"Leg, day"');
    expect(csv[2]).toContain('Squat,2,5,102.5');
    expect(csv[2]).toContain("'=cmd");
    expect(bodyweightCsv([{ id: '1', date: '2026-01-01', weight: 80, updatedAt: 1 }])).toBe('date,weight_kg\n2026-01-01,80\n');
  });
});

describe('sync merge', () => {
  const base: DataState = { exercises: [], templates: [], sessions: [], bodyweight: [], settings: { unit: 'kg', updatedAt: 0 } };
  it('keeps the newer version of each record, and newer deletions', () => {
    const local: BodyweightEntry[] = [{ id: '1', updatedAt: 5, date: 'a', weight: 1 }, { id: '2', updatedAt: 5, date: 'b', weight: 2 }];
    const remote = [{ id: '1', updatedAt: 3, date: 'x', weight: 9 }, { id: '2', updatedAt: 9, date: 'b', weight: 2, deleted: true }, { id: '3', updatedAt: 1, date: 'c', weight: 3 }];
    const merged = mergeById(local, remote);
    expect(merged.find((r) => r.id === '1')!.date).toBe('a');
    expect(merged.find((r) => r.id === '2')!.deleted).toBe(true);
    expect(merged).toHaveLength(3);
  });
  it('collects local changes since the last push and applies remote changes', () => {
    const state = { ...base, bodyweight: [{ id: '1', updatedAt: 10, date: 'a', weight: 1 }, { id: '2', updatedAt: 2, date: 'b', weight: 2 }], settings: { unit: 'lb' as const, updatedAt: 11 } };
    const ch = localChanges(state, 5);
    expect(ch.bodyweight!.map((r) => r.id)).toEqual(['1']);
    expect(ch.settings!.unit).toBe('lb');
    const next = applyChanges(state, { settings: { unit: 'kg', updatedAt: 3 }, templates: [{ id: 't', updatedAt: 1, name: 'A', items: [] } as any] });
    expect(next.settings.unit).toBe('lb');
    expect(next.templates).toHaveLength(1);
  });
});
