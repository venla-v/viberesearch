import { estimate1RM } from '../oneRm';
import { kgToUnit, unitToKg, formatWeight } from '../units';
import { lastPerformance, exerciseHistory, isPersonalBest } from '../history';
import {
  startSession, addExercise, removeExercise, moveExercise, addSet, updateSet, removeSet, toggleSet, finishSession, sessionToTemplate,
} from '../workout';
import { workoutCounts, durationSeries, volumeSeries, progressSeries, rangeStart } from '../stats';
import { predictTrend } from '../prediction';
import { mergeRemote, localChanges } from '../sync';
import { toCsv } from '../csv';
import type { Session, Template, Data } from '../../types';

const DAY = 86400000;
const T0 = Date.UTC(2026, 0, 5, 12); // a Monday

let n = 0;
const id = () => `id${++n}`;

const session = (startedAt: number, exs: [string, [number, number][]][], over: Partial<Session> = {}): Session => ({
  id: id(), updatedAt: startedAt, name: 'W', startedAt, endedAt: startedAt + 3600000,
  exercises: exs.map(([exerciseId, sets]) => ({
    id: id(), exerciseId, sets: sets.map(([weight, reps]) => ({ id: id(), weight, reps, completed: true })),
  })),
  ...over,
});

describe('estimated 1RM (Epley)', () => {
  it('equals the weight for a single rep', () => expect(estimate1RM(100, 1)).toBe(100));
  it('grows with reps', () => expect(estimate1RM(100, 10)).toBeCloseTo(133.33, 2));
  it('is 0 for zero reps or weight', () => {
    expect(estimate1RM(100, 0)).toBe(0);
    expect(estimate1RM(0, 5)).toBe(0);
  });
});

describe('units', () => {
  it('converts kg <-> lb', () => {
    expect(kgToUnit(100, 'lb')).toBeCloseTo(220.46, 2);
    expect(unitToKg(220.462, 'lb')).toBeCloseTo(100, 2);
    expect(kgToUnit(100, 'kg')).toBe(100);
  });
  it('round-trips lb plate increments without drift', () => expect(formatWeight(unitToKg(2.5, 'lb'), 'lb')).toBe('2.5'));
  it('formats without trailing zeros', () => expect(formatWeight(60, 'kg')).toBe('60'));
});

describe('history and previous results', () => {
  const s1 = session(T0, [['squat', [[100, 5], [100, 5]]]]);
  const s2 = session(T0 + 7 * DAY, [['bench', [[60, 8]]]]);
  const s3 = session(T0 + 14 * DAY, [['squat', [[105, 5], [105, 4], [100, 6]]]]);
  const all = [s2, s3, s1];

  it('finds the most recent sets for an exercise', () => {
    expect(lastPerformance(all, 'squat')!.sets.map((s) => [s.weight, s.reps])).toEqual([[105, 5], [105, 4], [100, 6]]);
  });
  it('ignores the session being viewed', () => {
    expect(lastPerformance(all, 'squat', s3)!.sets[0].weight).toBe(100);
  });
  it('when editing an old workout, only uses sessions before it', () => {
    expect(lastPerformance(all, 'squat', s1)).toBeUndefined();
    expect(isPersonalBest(all, 'squat', { weight: 104, reps: 5 }, s1)).toBe(false);
  });
  it('ignores deleted sessions', () => {
    expect(lastPerformance([{ ...s3, deleted: true }, s1], 'squat')!.sets[0].weight).toBe(100);
  });
  it('returns undefined for an exercise never done', () => expect(lastPerformance(all, 'deadlift')).toBeUndefined());
  it('lists the full history of an exercise, newest first', () => {
    expect(exerciseHistory(all, 'squat').map((h) => h.session.id)).toEqual([s3.id, s1.id]);
  });
  it('detects a personal best on weight or on reps at a weight', () => {
    expect(isPersonalBest(all, 'squat', { weight: 110, reps: 1 })).toBe(true);
    expect(isPersonalBest(all, 'squat', { weight: 100, reps: 7 })).toBe(true);
    expect(isPersonalBest(all, 'squat', { weight: 100, reps: 5 })).toBe(false);
    expect(isPersonalBest(all, 'deadlift', { weight: 50, reps: 5 })).toBe(false); // first time is not a "beat"
  });
});

describe('logging a workout', () => {
  const prev = [session(T0, [['squat', [[100, 5], [102.5, 3]]]])];

  it('starts empty', () => {
    const s = startSession(null, prev, T0 + DAY);
    expect(s.exercises).toEqual([]);
    expect(s.startedAt).toBe(T0 + DAY);
    expect(s.endedAt).toBeUndefined();
  });

  it('prefills added exercises from the last time, not completed', () => {
    const s = addExercise(startSession(null, prev, T0 + DAY), 'squat', prev);
    expect(s.exercises[0].sets.map((x) => [x.weight, x.reps, x.completed])).toEqual([[100, 5, false], [102.5, 3, false]]);
  });

  it('starts an unknown exercise with one blank set', () => {
    const s = addExercise(startSession(null, [], T0), 'row', []);
    expect(s.exercises[0].sets).toHaveLength(1);
    expect(s.exercises[0].sets[0]).toMatchObject({ weight: 0, reps: 0 });
  });

  it('starts from a template: planned set count, history first, then targets', () => {
    const tpl: Template = {
      id: 't1', updatedAt: 0, name: 'Legs',
      items: [{ exerciseId: 'squat', sets: 3 }, { exerciseId: 'lunge', sets: 2, reps: 10, weight: 20 }],
    };
    const s = startSession(tpl, prev, T0 + DAY);
    expect(s.name).toBe('Legs');
    expect(s.templateId).toBe('t1');
    expect(s.exercises[0].sets.map((x) => [x.weight, x.reps])).toEqual([[100, 5], [102.5, 3], [102.5, 3]]);
    expect(s.exercises[1].sets.map((x) => [x.weight, x.reps])).toEqual([[20, 10], [20, 10]]);
  });

  it('adds a set copying the previous one, edits, completes, deletes', () => {
    let s = addExercise(startSession(null, [], T0), 'row', []);
    const exId = s.exercises[0].id;
    s = updateSet(s, exId, s.exercises[0].sets[0].id, { weight: 50, reps: 10 });
    s = addSet(s, exId);
    expect(s.exercises[0].sets[1]).toMatchObject({ weight: 50, reps: 10, completed: false });
    s = toggleSet(s, exId, s.exercises[0].sets[1].id);
    expect(s.exercises[0].sets[1].completed).toBe(true);
    s = removeSet(s, exId, s.exercises[0].sets[0].id);
    expect(s.exercises[0].sets).toHaveLength(1);
  });

  it('reorders and removes exercises', () => {
    let s = startSession(null, [], T0);
    for (const e of ['a', 'b', 'c']) s = addExercise(s, e, []);
    s = moveExercise(s, 2, -1);
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['a', 'c', 'b']);
    expect(moveExercise(s, 0, -1)).toBe(s); // out of range is a no-op
    s = removeExercise(s, s.exercises[0].id);
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['c', 'b']);
  });

  it('finishing records end time', () => {
    const s = finishSession(startSession(null, [], T0), T0 + 4500000);
    expect(s.endedAt).toBe(T0 + 4500000);
    expect(s.updatedAt).toBe(T0 + 4500000);
  });

  it('saves a session as a template', () => {
    const s = addExercise(addExercise(startSession(null, prev, T0 + DAY), 'squat', prev), 'row', []);
    const t = sessionToTemplate(s, 'My plan', T0);
    expect(t.name).toBe('My plan');
    expect(t.items).toEqual([{ exerciseId: 'squat', sets: 2 }, { exerciseId: 'row', sets: 1 }]);
  });
});

describe('statistics', () => {
  const now = T0 + 20 * DAY;
  const ss = [
    session(T0, [['squat', [[100, 5], [100, 5]]]]),
    session(T0 + 2 * DAY, [['squat', [[100, 6]]], ['bench', [[60, 10]]]]),
    session(T0 + 14 * DAY, [['squat', [[110, 3]]]], { endedAt: T0 + 14 * DAY + 1800000 }),
  ];

  it('range start for all time is 0, otherwise subtracts', () => {
    expect(rangeStart('all', now)).toBe(0);
    expect(rangeStart('week', now)).toBe(now - 7 * DAY);
  });

  it('counts workouts per week bucket', () => {
    const buckets = workoutCounts(ss, 'week', 'month', now);
    expect(buckets.reduce((a, b) => a + b.value, 0)).toBe(3);
    expect(buckets.find((b) => b.start === new Date(2026, 0, 5).getTime())?.value).toBe(2); // local Monday 00:00
  });

  it('gives durations in minutes per session', () => {
    expect(durationSeries(ss, 'all', now).map((p) => p.value)).toEqual([60, 60, 30]);
  });

  it('totals sets and reps, overall and per exercise, counting only completed sets', () => {
    const withIncomplete = [...ss, session(T0 + 15 * DAY, [['squat', [[1, 1]]]])];
    withIncomplete[3].exercises[0].sets[0].completed = false;
    const overall = volumeSeries(withIncomplete, 'all', now);
    expect(overall.map((p) => [p.sets, p.reps])).toEqual([[2, 10], [2, 16], [1, 3]]);
    const bench = volumeSeries(withIncomplete, 'all', now, 'bench');
    expect(bench.map((p) => [p.sets, p.reps])).toEqual([[1, 10]]);
  });

  it('tracks top-set weight and best estimated 1RM per session', () => {
    const p = progressSeries(ss, 'squat', 'all', now);
    expect(p.map((x) => x.topSet)).toEqual([100, 100, 110]);
    expect(p[1].e1rm).toBeCloseTo(120, 5);
  });

  it('filters by range', () => expect(durationSeries(ss, 'week', now)).toHaveLength(1));
});

describe('prediction', () => {
  const pts = (vals: number[], gapDays = 7) => vals.map((v, i) => ({ t: T0 + i * gapDays * DAY, value: v }));

  it('needs enough sessions over enough weeks', () => {
    expect(predictTrend(pts([100, 102, 104]), 28)).toBeNull(); // too few
    expect(predictTrend(pts([100, 101, 102, 103], 1), 28)).toBeNull(); // too short a span
  });

  it('projects a linear trend forward', () => {
    const p = predictTrend(pts([100, 102.5, 105, 107.5]), 28)!;
    expect(p.perWeek).toBeCloseTo(2.5, 5);
    const last = p.projected.at(-1)!;
    expect(last.t).toBe(T0 + 21 * DAY + 28 * DAY);
    expect(last.value).toBeCloseTo(117.5, 5);
  });
});

describe('sync merge', () => {
  const base: Data = {
    exercises: [], templates: [], bodyweights: [],
    sessions: [session(T0, [], { id: 's1', updatedAt: 10, name: 'local' })],
    settings: { id: 'settings', updatedAt: 0, unit: 'kg' },
  };

  it('keeps the newer version of each record', () => {
    const merged = mergeRemote(base, [
      { kind: 'sessions', id: 's1', updatedAt: 5, data: { name: 'older' } },
      { kind: 'bodyweights', id: 'b1', updatedAt: 3, data: { date: '2026-01-01', weight: 80 } },
      { kind: 'settings', id: 'settings', updatedAt: 9, data: { unit: 'lb' } },
    ]);
    expect(merged.sessions[0].name).toBe('local');
    expect(merged.bodyweights[0]).toMatchObject({ id: 'b1', weight: 80, updatedAt: 3 });
    expect(merged.settings.unit).toBe('lb');
    const newer = mergeRemote(base, [{ kind: 'sessions', id: 's1', updatedAt: 20, deleted: true, data: { name: 'x' } }]);
    expect(newer.sessions[0].deleted).toBe(true);
  });

  it('lists local changes since a time', () => {
    expect(localChanges(base, 9).map((c) => c.id)).toEqual(['s1']);
    expect(localChanges(base, 10)).toEqual([]);
  });
});

describe('csv export', () => {
  it('writes one row per set with escaping', () => {
    const data: Data = {
      exercises: [{ id: 'c1', updatedAt: 0, name: 'Odd, "lift"', muscle: 'core' }], templates: [], bodyweights: [{ id: 'b', updatedAt: 0, date: '2026-01-02', weight: 80 }],
      sessions: [session(T0, [['c1', [[10, 5]]]], { name: 'Day 1' })],
      settings: { id: 'settings', updatedAt: 0, unit: 'kg' },
    };
    const lines = toCsv(data).trim().split('\n');
    expect(lines[0]).toBe('type,date,workout,exercise,set,weight_kg,reps,completed,duration_min');
    expect(lines[1]).toBe('set,2026-01-05T12:00:00.000Z,Day 1,"Odd, ""lift""",1,10,5,true,60');
    expect(lines[2]).toBe('bodyweight,2026-01-02,,,,80,,,');
  });
});
