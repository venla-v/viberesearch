import { e1rm } from '../e1rm';
import { lastPerformance } from '../history';
import {
  newWorkout, addExercise, removeExercise, moveExercise, addSet, updateSet, deleteSet,
  toggleSetDone, finishWorkout, workoutToTemplate, unfinishedSets,
} from '../workout';
import { countWorkouts, durations, volume, exerciseProgress, inRange } from '../stats';
import { predict } from '../predict';
import { mergeRecords } from '../sync';
import { toCsv } from '../csv';
import { toDisplay, fromDisplay } from '../units';
import type { Workout } from '../types';

const DAY = 86400000;
const T0 = new Date(2026, 0, 5, 10).getTime(); // a Monday, local time

function done(id: string, start: number, exs: [string, [number, number][]][]): Workout {
  return {
    id, updatedAt: start, startedAt: start, endedAt: start + 3600000,
    exercises: exs.map(([exerciseId, sets], i) => ({
      key: `${id}-${i}`, exerciseId,
      sets: sets.map(([reps, weight], j) => ({ id: `${id}-${i}-${j}`, reps, weight, done: true })),
    })),
  };
}

describe('e1rm', () => {
  test('Epley formula for multiple reps', () => expect(e1rm(100, 10)).toBeCloseTo(133.33, 1));
  test('one rep equals the weight', () => expect(e1rm(100, 1)).toBe(100));
  test('zero reps gives zero', () => expect(e1rm(100, 0)).toBe(0));
});

describe('units', () => {
  test('converts kg to lb for display and back', () => {
    expect(toDisplay(100, 'lb')).toBeCloseTo(220.5, 1);
    expect(fromDisplay(220.462, 'lb')).toBeCloseTo(100, 2);
    expect(toDisplay(80, 'kg')).toBe(80);
  });
});

describe('history: previous results', () => {
  const ws = [
    done('a', T0, [['squat', [[5, 100], [5, 100]]]]),
    done('b', T0 + 2 * DAY, [['bench', [[8, 60]]]]),
    done('c', T0 + 4 * DAY, [['squat', [[5, 105], [4, 105]]]]),
  ];
  test('returns sets from the most recent finished workout with the exercise', () => {
    expect(lastPerformance(ws, 'squat')!.map((s) => [s.reps, s.weight])).toEqual([[5, 105], [4, 105]]);
  });
  test('ignores deleted workouts and unknown exercises', () => {
    const del = ws.map((w) => (w.id === 'c' ? { ...w, deleted: true } : w));
    expect(lastPerformance(del, 'squat')!.map((s) => s.weight)).toEqual([100, 100]);
    expect(lastPerformance(ws, 'deadlift')).toBeNull();
  });
  test('adding an exercise pre-fills sets from last time, not completed', () => {
    const w = addExercise(newWorkout(T0 + 10 * DAY), 'squat', ws);
    expect(w.exercises[0].sets.map((s) => [s.reps, s.weight, s.done])).toEqual([[5, 105, false], [4, 105, false]]);
  });
  test('adding a never-done exercise starts with one empty set', () => {
    const w = addExercise(newWorkout(T0), 'deadlift', ws);
    expect(w.exercises[0].sets).toHaveLength(1);
    expect(w.exercises[0].sets[0]).toMatchObject({ reps: 0, weight: 0, done: false });
  });
});

describe('workout logging', () => {
  test('starting from a template adds its exercises with planned sets', () => {
    const tpl = { id: 't', updatedAt: 0, name: 'Legs', items: [{ exerciseId: 'squat', sets: 3, reps: 5, weight: 90 }] };
    const w = newWorkout(T0, tpl, []);
    expect(w.templateId).toBe('t');
    expect(w.exercises[0].sets.map((s) => [s.reps, s.weight])).toEqual([[5, 90], [5, 90], [5, 90]]);
  });
  test('template start prefers previous results over template targets', () => {
    const tpl = { id: 't', updatedAt: 0, name: 'Legs', items: [{ exerciseId: 'squat', sets: 1 }] };
    const w = newWorkout(T0 + DAY, tpl, [done('a', T0, [['squat', [[5, 100], [5, 100]]]])]);
    expect(w.exercises[0].sets.map((s) => s.weight)).toEqual([100, 100]);
  });
  test('add, update, complete and delete sets', () => {
    let w = addExercise(newWorkout(T0), 'squat', []);
    const key = w.exercises[0].key;
    w = addSet(w, key);
    expect(w.exercises[0].sets).toHaveLength(2);
    const sid = w.exercises[0].sets[1].id;
    w = updateSet(w, key, sid, { reps: 8, weight: 50 });
    w = toggleSetDone(w, key, sid);
    expect(w.exercises[0].sets[1]).toMatchObject({ reps: 8, weight: 50, done: true });
    w = deleteSet(w, key, w.exercises[0].sets[0].id);
    expect(w.exercises[0].sets.map((s) => s.id)).toEqual([sid]);
  });
  test('new set copies the previous set values', () => {
    let w = addExercise(newWorkout(T0), 'squat', []);
    const key = w.exercises[0].key;
    w = updateSet(w, key, w.exercises[0].sets[0].id, { reps: 5, weight: 80 });
    w = addSet(w, key);
    expect(w.exercises[0].sets[1]).toMatchObject({ reps: 5, weight: 80, done: false });
  });
  test('reorder and remove exercises', () => {
    let w = newWorkout(T0);
    for (const e of ['a', 'b', 'c']) w = addExercise(w, e, []);
    w = moveExercise(w, 2, -1);
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['a', 'c', 'b']);
    w = moveExercise(w, 0, -1); // no-op at the edge
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['a', 'c', 'b']);
    w = removeExercise(w, w.exercises[1].key);
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['a', 'b']);
  });
  test('finishing records end time and keeps only completed sets with reps', () => {
    let w = addExercise(newWorkout(T0), 'squat', []);
    w = addExercise(w, 'bench', []);
    const sq = w.exercises[0].key;
    w = updateSet(w, sq, w.exercises[0].sets[0].id, { reps: 5, weight: 100 });
    w = toggleSetDone(w, sq, w.exercises[0].sets[0].id);
    w = addSet(w, sq); // pre-filled 5 x 100 but never completed
    w = updateSet(w, w.exercises[1].key, w.exercises[1].sets[0].id, { reps: 8, weight: 60 }); // bench not completed
    const f = finishWorkout(w, T0 + 1800000);
    expect(f.endedAt).toBe(T0 + 1800000);
    expect(f.exercises.map((e) => e.exerciseId)).toEqual(['squat']);
    expect(f.exercises[0].sets).toHaveLength(1);
  });
  test('counts sets that would be dropped on finish', () => {
    let w = addExercise(newWorkout(T0), 'squat', []);
    w = updateSet(w, w.exercises[0].key, w.exercises[0].sets[0].id, { reps: 5, weight: 100 });
    expect(unfinishedSets(w)).toBe(1);
    w = toggleSetDone(w, w.exercises[0].key, w.exercises[0].sets[0].id);
    expect(unfinishedSets(w)).toBe(0);
  });
  test('workout can be saved as a template', () => {
    let w = addExercise(newWorkout(T0), 'squat', []);
    w = addSet(w, w.exercises[0].key);
    const t = workoutToTemplate(w, 'My day');
    expect(t.name).toBe('My day');
    expect(t.items).toEqual([{ exerciseId: 'squat', sets: 2 }]);
  });
});

describe('statistics', () => {
  const ws = [
    done('a', T0, [['squat', [[5, 100], [5, 100]]]]),
    done('b', T0 + 1 * DAY, [['bench', [[8, 60]]]]),
    done('c', T0 + 8 * DAY, [['squat', [[3, 110]]]]),
    { ...done('d', T0 + 9 * DAY, [['squat', [[1, 999]]]]), deleted: true },
  ];
  test('counts workouts per week bucket', () => {
    const c = countWorkouts(ws, 'week');
    expect(c.map((b) => b.value)).toEqual([2, 1]);
    expect(c[0].t).toBe(new Date(2026, 0, 5).getTime()); // week starts Monday at local midnight
  });
  test('counts workouts per month', () => {
    expect(countWorkouts(ws, 'month').map((b) => b.value)).toEqual([3]);
  });
  test('durations in minutes per workout', () => {
    expect(durations(ws).map((p) => p.value)).toEqual([60, 60, 60]);
  });
  test('total sets and reps overall and per exercise', () => {
    expect(volume(ws)).toEqual({ sets: 4, reps: 21, perSession: [
      { t: T0, sets: 2, reps: 10 }, { t: T0 + DAY, sets: 1, reps: 8 }, { t: T0 + 8 * DAY, sets: 1, reps: 3 }] });
    expect(volume(ws, 'squat').sets).toBe(3);
    expect(volume(ws, 'squat').reps).toBe(13);
  });
  test('only completed sets with reps count', () => {
    const w = done('x', T0, [['squat', [[5, 100], [0, 100]]]]);
    w.exercises[0].sets[0].done = false;
    expect(volume([w]).sets).toBe(0);
  });
  test('exercise progress gives top-set weight and best e1RM per session', () => {
    const p = exerciseProgress(ws, 'squat');
    expect(p.map((x) => x.top)).toEqual([100, 110]);
    expect(p[0].e1rm).toBeCloseTo(116.67, 1);
    expect(p[1].e1rm).toBeCloseTo(121, 1);
  });
  test('range filter keeps recent points', () => {
    const pts = [{ t: T0 }, { t: T0 + 40 * DAY }];
    expect(inRange(pts, 'month', T0 + 41 * DAY)).toEqual([{ t: T0 + 40 * DAY }]);
    expect(inRange(pts, 'all', T0 + 41 * DAY)).toHaveLength(2);
  });
});

describe('prediction', () => {
  const series = [0, 7, 14, 21, 28].map((d, i) => ({ t: T0 + d * DAY, value: 100 + i * 2.5 }));
  test('needs enough data: at least 4 sessions over 3 weeks', () => {
    expect(predict(series.slice(0, 3))).toBeNull();
    const tight = [0, 1, 2, 3].map((d) => ({ t: T0 + d * DAY, value: 100 }));
    expect(predict(tight)).toBeNull();
  });
  test('fits a linear trend and projects forward', () => {
    const p = predict(series, 28)!;
    expect(p.perWeek).toBeCloseTo(2.5, 5);
    const last = p.points[p.points.length - 1];
    expect(last.t).toBe(T0 + 56 * DAY);
    expect(last.value).toBeCloseTo(120, 5);
    expect(p.points[0].t).toBe(T0 + 28 * DAY); // starts at last data point
  });
  test('projection never goes below zero', () => {
    const down = [0, 7, 14, 21].map((d, i) => ({ t: T0 + d * DAY, value: 30 - i * 10 }));
    expect(Math.min(...predict(down, 90)!.points.map((p) => p.value))).toBeGreaterThanOrEqual(0);
  });
});

describe('sync merge', () => {
  test('newer record wins, tombstones win when newer, unknown records are added', () => {
    const local: { id: string; updatedAt: number; v: string; deleted?: boolean }[] = [{ id: '1', updatedAt: 5, v: 'L' }, { id: '2', updatedAt: 1, v: 'L' }];
    const remote = [{ id: '1', updatedAt: 3, v: 'R' }, { id: '2', updatedAt: 4, deleted: true, v: 'R' }, { id: '3', updatedAt: 1, v: 'R' }];
    const m = mergeRecords(local, remote);
    expect(m.find((r) => r.id === '1')!.v).toBe('L');
    expect(m.find((r) => r.id === '2')!.deleted).toBe(true);
    expect(m.find((r) => r.id === '3')!.v).toBe('R');
  });
});

describe('csv export', () => {
  test('one row per set with escaped names', () => {
    const csv = toCsv([done('a', T0, [['x', [[5, 100]]]])], { x: 'Press, "strict"' });
    expect(csv.split('\n')).toEqual([
      'workout_id,started_at,ended_at,exercise,set,reps,weight_kg,completed',
      `a,${new Date(T0).toISOString()},${new Date(T0 + 3600000).toISOString()},"Press, ""strict""",1,5,100,true`,
    ]);
  });
});
