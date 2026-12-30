/// <reference types="jest" />
import { estimate1RM } from '@/lib/oneRm';
import { exerciseHistory, initialSets, isPersonalBest, lastPerformance, personalBests } from '@/lib/history';
import { addExercise, addSet, finishWorkout, incompleteSetCount, moveExercise, removeSet, startWorkout, templateFromWorkout, updateSet, formatDuration } from '@/lib/workout';
import { bodyweightSeries, durationSeries, exerciseProgress, periodTotals, rangeStart } from '@/lib/stats';
import { hasEnoughData, predict } from '@/lib/predict';
import { applyRemote, collectChanges, remainingDirty, type DataState } from '@/lib/sync';
import { exportCsv } from '@/lib/csv';
import { formatWeight, fromDisplay, parseNumber } from '@/lib/units';
import { BUILT_IN_EXERCISES, MUSCLE_GROUPS, searchExercises } from '@/lib/library';
import type { Template, Workout } from '@/lib/types';

const DAY = 86400000;
const NOW = new Date('2026-06-15T18:00:00').getTime();

let n = 0;
function done(daysAgo: number, exerciseId: string, sets: [number, number][], durationMin = 60): Workout {
  const startedAt = NOW - daysAgo * DAY;
  return {
    id: `w${n++}`, startedAt, endedAt: startedAt + durationMin * 60000, updatedAt: startedAt,
    exercises: [{ id: `e${n}`, exerciseId, sets: sets.map(([weight, reps], i) => ({ id: `s${n}-${i}`, weight, reps, completed: true })) }],
  };
}

describe('estimated 1RM', () => {
  it('uses Epley and handles edge cases', () => {
    expect(estimate1RM(100, 1)).toBe(100);
    expect(estimate1RM(100, 10)).toBeCloseTo(133.33, 2);
    expect(estimate1RM(100, 0)).toBeNull();
    expect(estimate1RM(null, 5)).toBeNull();
  });
});

describe('library', () => {
  it('has 2–5 exercises per muscle group and searches by name and group', () => {
    for (const m of MUSCLE_GROUPS) {
      const count = BUILT_IN_EXERCISES.filter((e) => e.muscle === m).length;
      expect(count).toBeGreaterThanOrEqual(2);
      expect(count).toBeLessThanOrEqual(5);
    }
    expect(searchExercises(BUILT_IN_EXERCISES, 'curl', null).map((e) => e.name)).toEqual(['Barbell Curl', 'Dumbbell Curl', 'Hammer Curl', 'Leg Curl']);
    expect(searchExercises(BUILT_IN_EXERCISES, 'curl', 'legs').map((e) => e.name)).toEqual(['Leg Curl']);
  });
});

describe('history and previous results', () => {
  const history = [done(10, 'squat', [[80, 5]]), done(3, 'squat', [[100, 5], [100, 5], [90, 8]]), done(1, 'bench', [[60, 8]])];

  it('finds the most recent sets for an exercise', () => {
    expect(lastPerformance(history, 'squat')!.sets.map((s) => s.weight)).toEqual([100, 100, 90]);
    expect(lastPerformance(history, 'deadlift')).toBeNull();
    expect(exerciseHistory(history, 'squat')).toHaveLength(2);
  });

  it('ignores unfinished, deleted and incomplete data', () => {
    const extra: Workout[] = [
      { ...done(0, 'squat', [[200, 1]]), endedAt: undefined },
      { ...done(0, 'squat', [[210, 1]]), deleted: true },
    ];
    const notCompleted = done(0, 'squat', [[220, 1]]);
    notCompleted.exercises[0].sets[0].completed = false;
    expect(lastPerformance([...history, ...extra, notCompleted], 'squat')!.sets[0].weight).toBe(100);
  });

  it('pre-fills new sets from previous values, falling back to template targets', () => {
    const prev = lastPerformance(history, 'squat')!.sets;
    expect(initialSets(prev).map((s) => [s.weight, s.reps, s.completed])).toEqual([[100, 5, false], [100, 5, false], [90, 8, false]]);
    expect(initialSets(prev, { exerciseId: 'squat', sets: 4 }).map((s) => s.weight)).toEqual([100, 100, 90, 90]);
    expect(initialSets(null, { exerciseId: 'x', sets: 2, reps: 10, weight: 40 }).map((s) => [s.weight, s.reps])).toEqual([[40, 10], [40, 10]]);
    expect(initialSets(null)).toHaveLength(1);
  });

  it('detects personal bests', () => {
    const bests = personalBests(history, 'squat')!;
    expect(bests.weight).toBe(100);
    expect(isPersonalBest({ id: 'a', weight: 102.5, reps: 1, completed: true }, bests)).toBe(true);
    expect(isPersonalBest({ id: 'a', weight: 95, reps: 10, completed: true }, bests)).toBe(true); // e1RM 126.7 > 116.7
    expect(isPersonalBest({ id: 'a', weight: 100, reps: 5, completed: true }, bests)).toBe(false);
    expect(isPersonalBest({ id: 'a', weight: 150, reps: 5, completed: false }, bests)).toBe(false);
  });
});

describe('logging a workout', () => {
  const history = [done(3, 'squat', [[100, 5], [100, 5]])];
  const template: Template = { id: 't1', name: 'Legs', updatedAt: 0, exercises: [{ exerciseId: 'squat', sets: 3 }, { exerciseId: 'leg-press', sets: 2, reps: 12, weight: 150 }] };

  it('starts from a template with pre-filled sets', () => {
    const w = startWorkout(history, NOW, template);
    expect(w.startedAt).toBe(NOW);
    expect(w.templateName).toBe('Legs');
    expect(w.exercises.map((e) => e.sets.length)).toEqual([3, 2]);
    expect(w.exercises[0].sets[2].weight).toBe(100);
    expect(w.exercises[1].sets[0]).toMatchObject({ weight: 150, reps: 12 });
  });

  it('adds, edits, completes, reorders and removes, then finishes keeping only completed sets', () => {
    let w = startWorkout(history, NOW);
    w = addExercise(w, 'squat', history);
    w = addExercise(w, 'bench', history);
    expect(w.exercises[0].sets).toHaveLength(2);
    w = moveExercise(w, w.exercises[1].id, -1);
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['bench', 'squat']);
    const sq = w.exercises[1];
    w = updateSet(w, sq.id, sq.sets[0].id, { weight: 105, completed: true });
    w = addSet(w, sq.id);
    expect(w.exercises[1].sets[2]).toMatchObject({ weight: 100, reps: 5, completed: false });
    w = removeSet(w, sq.id, w.exercises[1].sets[1].id);
    expect(incompleteSetCount(w)).toBe(2);
    const f = finishWorkout(w, NOW + 3600000);
    expect(f.endedAt).toBe(NOW + 3600000);
    expect(f.exercises).toHaveLength(1);
    expect(f.exercises[0].sets.map((s) => s.weight)).toEqual([105]);
    expect(templateFromWorkout(f, 'Mine', NOW).exercises).toEqual([{ exerciseId: 'squat', sets: 1 }]);
  });

  it('formats durations', () => {
    expect(formatDuration(65000)).toBe('1:05');
    expect(formatDuration(3723000)).toBe('1:02:03');
  });
});

describe('statistics', () => {
  const ws = [done(1, 'squat', [[100, 5], [100, 5]], 50), done(2, 'bench', [[60, 10]], 40), done(40, 'squat', [[90, 5]], 70)];

  it('counts workouts, sets and reps per period, overall and per exercise', () => {
    const week = periodTotals(ws, 'week', NOW);
    expect(week).toHaveLength(7);
    expect(week.reduce((a, b) => a + b.workouts, 0)).toBe(2);
    expect(week.reduce((a, b) => a + b.sets, 0)).toBe(3);
    expect(week.reduce((a, b) => a + b.reps, 0)).toBe(20);
    const squatYear = periodTotals(ws, 'year', NOW, 'squat');
    expect(squatYear.reduce((a, b) => a + b.workouts, 0)).toBe(2);
    expect(squatYear.reduce((a, b) => a + b.reps, 0)).toBe(15);
    expect(periodTotals(ws, 'all', NOW).reduce((a, b) => a + b.workouts, 0)).toBe(3);
  });

  it('range start is inclusive of today', () => {
    expect(rangeStart('week', NOW)).toBe(new Date('2026-06-09T00:00:00').getTime());
  });

  it('reports durations and exercise progress oldest first', () => {
    expect(durationSeries(ws).map((p) => p.v)).toEqual([70, 40, 50]);
    const p = exerciseProgress(ws, 'squat');
    expect(p.map((x) => x.topSet)).toEqual([90, 100]);
    expect(p[1].e1rm).toBeCloseTo(116.67, 2);
  });

  it('sorts bodyweight and skips deleted entries', () => {
    const s = bodyweightSeries([
      { id: 'a', date: '2026-02-01', weight: 80, updatedAt: 0 },
      { id: 'b', date: '2026-01-01', weight: 82, updatedAt: 0 },
      { id: 'c', date: '2026-03-01', weight: 1, updatedAt: 0, deleted: true },
    ]);
    expect(s.map((x) => x.v)).toEqual([82, 80]);
  });
});

describe('prediction', () => {
  const pts = [0, 7, 14, 21].map((d, i) => ({ t: NOW + d * DAY, v: 100 + i * 2.5 }));

  it('requires several sessions over a few weeks', () => {
    expect(predict(pts.slice(0, 3))).toBeNull();
    expect(hasEnoughData([0, 1, 2, 3].map((d) => ({ t: NOW + d * DAY, v: 100 })))).toBe(false);
  });

  it('projects a linear trend', () => {
    const p = predict(pts, 28)!;
    expect(p.slopePerWeek).toBeCloseTo(2.5, 5);
    expect(p.end.t).toBe(NOW + 49 * DAY);
    expect(p.end.v).toBeCloseTo(117.5, 5);
  });

  it('never predicts below zero', () => {
    const down = [0, 7, 14, 21].map((d, i) => ({ t: NOW + d * DAY, v: 30 - i * 10 }));
    expect(predict(down, 60)!.end.v).toBe(0);
  });
});

describe('sync merge', () => {
  const base = (): DataState => ({
    exercises: {}, templates: {}, bodyweights: {},
    workouts: { a: { ...done(1, 'squat', [[100, 5]]), id: 'a', updatedAt: 10 } },
    settings: { id: 'settings', unit: 'kg', updatedAt: 1 },
  });

  it('collects dirty records including deletions', () => {
    const d = base();
    d.templates.t = { id: 't', updatedAt: 5, deleted: true } as never;
    const c = collectChanges(d, ['workout:a', 'template:t', 'workout:missing']);
    expect(c.map((x) => [x.id, x.deleted])).toEqual([['a', false], ['t', true]]);
  });

  it('keeps newer local edits and accepts newer remote ones', () => {
    const d = applyRemote(base(), [
      { type: 'workout', id: 'a', updatedAt: 5, deleted: true, data: null },
      { type: 'settings', id: 'settings', updatedAt: 2, deleted: false, data: { unit: 'lb' } },
      { type: 'bodyweight', id: 'b', updatedAt: 3, deleted: false, data: { date: '2026-01-01', weight: 80 } },
    ]);
    expect(d.workouts.a.deleted).toBeFalsy();
    expect(d.settings.unit).toBe('lb');
    expect(d.bodyweights.b.weight).toBe(80);
    const d2 = applyRemote(base(), [{ type: 'workout', id: 'a', updatedAt: 11, deleted: true, data: null }]);
    expect(d2.workouts.a.deleted).toBe(true);
  });

  it('keeps records dirty when edited while a push was in flight', () => {
    const d = base();
    const sent = collectChanges(d, ['workout:a', 'settings:settings']);
    d.workouts.a = { ...d.workouts.a, updatedAt: 20 };
    expect(remainingDirty(d, ['workout:a', 'settings:settings'], sent)).toEqual(['workout:a']);
  });
});

describe('units and export', () => {
  it('converts and parses weights', () => {
    expect(formatWeight(100, 'lb')).toBe('220.5');
    expect(formatWeight(fromDisplay(225, 'lb'), 'lb')).toBe('225');
    expect(formatWeight(62.5, 'kg')).toBe('62.5');
    expect(parseNumber('62,5')).toBe(62.5);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('-1')).toBeNull();
  });

  it('exports CSV with escaping', () => {
    const w = done(1, 'squat', [[100, 5]]);
    w.note = 'felt "great", PR';
    const csv = exportCsv([w], [{ id: 'b', date: '2026-01-01', weight: 80, updatedAt: 0 }], () => ({ name: 'Squat' }) as never, 'kg');
    const lines = csv.trim().split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('Squat,1,5,100,kg,"felt ""great"", PR"');
    expect(lines[2]).toBe('bodyweight,2026-01-01,,,,,,,,80,kg,');
  });
});
