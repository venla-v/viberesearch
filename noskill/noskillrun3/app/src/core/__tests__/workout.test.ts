import { describe, expect, it } from 'vitest';
import {
  addExercise,
  addSet,
  deleteSet,
  finishWorkout,
  formatClock,
  formatDuration,
  incompleteSetCount,
  moveExercise,
  prefillSets,
  removeExercise,
  setWorkoutTimes,
  startEmptyWorkout,
  startWorkoutFromTemplate,
  templateFromWorkout,
  toggleSetCompleted,
  updateSet,
  workoutDurationMs,
} from '../workout';
import type { Template } from '../types';
import { byId, DAY, set, T0, workout } from './helpers';

const BENCH = 'bi-bench-press';
const SQUAT = 'bi-squat';

describe('starting workouts (FR-7)', () => {
  it('starts an empty workout with the start time recorded', () => {
    const w = startEmptyWorkout(T0);
    expect(w.exercises).toEqual([]);
    expect(w.startedAt).toBe(T0);
    expect(w.endedAt).toBeNull();
    expect(w.templateId).toBeNull();
  });

  it('starts from a template with planned sets and targets when there is no history', () => {
    const t: Template = {
      id: 't1',
      name: 'Push',
      createdAt: 0,
      updatedAt: 0,
      exercises: [{ id: 'te1', exerciseId: BENCH, plannedSets: 4, targetReps: 8, targetWeight: 60 }],
    };
    const w = startWorkoutFromTemplate(t, {}, T0);
    expect(w.name).toBe('Push');
    expect(w.templateId).toBe('t1');
    expect(w.exercises).toHaveLength(1);
    expect(w.exercises[0]!.sets).toHaveLength(4);
    expect(w.exercises[0]!.sets.every((s) => s.reps === 8 && s.weight === 60 && !s.completed)).toBe(true);
  });

  it('pre-fills template sets from the previous session values (FR-19)', () => {
    const history = byId([workout(T0 - 7 * DAY, [{ exerciseId: BENCH, sets: [set(8, 70), set(6, 75)] }])]);
    const t: Template = {
      id: 't1',
      name: 'Push',
      createdAt: 0,
      updatedAt: 0,
      exercises: [{ id: 'te1', exerciseId: BENCH, plannedSets: 3, targetReps: 10, targetWeight: 50 }],
    };
    const sets = startWorkoutFromTemplate(t, history, T0).exercises[0]!.sets;
    expect(sets.map((s) => [s.reps, s.weight])).toEqual([
      [8, 70],
      [6, 75],
      [6, 75],
    ]);
  });
});

describe('editing a workout in progress (FR-8, FR-9, FR-10)', () => {
  it('adds an exercise pre-filled with the last session, keeping the same set count', () => {
    const history = byId([
      workout(T0 - 14 * DAY, [{ exerciseId: SQUAT, sets: [set(5, 90)] }]),
      workout(T0 - 7 * DAY, [
        { exerciseId: SQUAT, sets: [set(5, 100), set(5, 100), set(3, 105, true), set(10, 50, false)] },
      ]),
    ]);
    const w = addExercise(startEmptyWorkout(T0), SQUAT, history, T0 + 1000);
    const sets = w.exercises[0]!.sets;
    // Incomplete sets from last time are not counted as previous results.
    expect(sets.map((s) => [s.reps, s.weight, s.completed])).toEqual([
      [5, 100, false],
      [5, 100, false],
      [3, 105, false],
    ]);
    expect(w.updatedAt).toBe(T0 + 1000);
  });

  it('adds three empty sets for a never-done exercise', () => {
    const w = addExercise(startEmptyWorkout(T0), BENCH, {}, T0);
    expect(w.exercises[0]!.sets).toHaveLength(3);
    expect(w.exercises[0]!.sets[0]).toMatchObject({ reps: null, weight: null, completed: false });
  });

  it('removes and reorders exercises', () => {
    let w = startEmptyWorkout(T0);
    w = addExercise(w, BENCH, {}, T0);
    w = addExercise(w, SQUAT, {}, T0);
    w = addExercise(w, 'bi-deadlift', {}, T0);
    const [a, b, c] = w.exercises.map((e) => e.id);
    w = moveExercise(w, c!, -1, T0);
    expect(w.exercises.map((e) => e.id)).toEqual([a, c, b]);
    w = moveExercise(w, a!, -1, T0); // already first: unchanged
    expect(w.exercises.map((e) => e.id)).toEqual([a, c, b]);
    w = removeExercise(w, c!, T0);
    expect(w.exercises.map((e) => e.id)).toEqual([a, b]);
  });

  it('logs, edits, completes and deletes sets', () => {
    let w = addExercise(startEmptyWorkout(T0), BENCH, {}, T0);
    const we = w.exercises[0]!;
    const s1 = we.sets[0]!.id;
    w = updateSet(w, we.id, s1, { reps: 8, weight: 60 }, T0);
    w = addSet(w, we.id, T0);
    const added = w.exercises[0]!.sets[3]!;
    expect([added.reps, added.weight]).toEqual([null, null]); // copies last set (empty)
    w = updateSet(w, we.id, added.id, { reps: 6, weight: 65 }, T0);
    w = addSet(w, we.id, T0);
    expect(w.exercises[0]!.sets[4]).toMatchObject({ reps: 6, weight: 65 });
    w = toggleSetCompleted(w, we.id, s1, T0 + 5);
    expect(w.exercises[0]!.sets[0]).toMatchObject({ completed: true, completedAt: T0 + 5 });
    w = toggleSetCompleted(w, we.id, s1, T0 + 6);
    expect(w.exercises[0]!.sets[0]).toMatchObject({ completed: false, completedAt: null });
    w = deleteSet(w, we.id, s1, T0);
    expect(w.exercises[0]!.sets).toHaveLength(4);
    expect(w.exercises[0]!.sets.find((s) => s.id === s1)).toBeUndefined();
  });

  it('does not mutate the input workout', () => {
    const w = addExercise(startEmptyWorkout(T0), BENCH, {}, T0);
    const snapshot = JSON.stringify(w);
    updateSet(w, w.exercises[0]!.id, w.exercises[0]!.sets[0]!.id, { reps: 1 }, T0);
    toggleSetCompleted(w, w.exercises[0]!.id, w.exercises[0]!.sets[0]!.id, T0);
    expect(JSON.stringify(w)).toBe(snapshot);
  });
});

describe('finishing (FR-11, FR-12)', () => {
  function sample() {
    let w = addExercise(startEmptyWorkout(T0), BENCH, {}, T0);
    w = addExercise(w, SQUAT, {}, T0);
    const [e1, e2] = w.exercises;
    w = updateSet(w, e1!.id, e1!.sets[0]!.id, { reps: 8, weight: 60 }, T0);
    w = toggleSetCompleted(w, e1!.id, e1!.sets[0]!.id, T0);
    w = updateSet(w, e1!.id, e1!.sets[1]!.id, { reps: 8, weight: 60 }, T0);
    void e2;
    return w;
  }

  it('records end time and duration automatically', () => {
    const w = finishWorkout(sample(), T0 + 45 * 60000);
    expect(w.endedAt).toBe(T0 + 45 * 60000);
    expect(workoutDurationMs(w)).toBe(45 * 60000);
  });

  it('drops incomplete sets and empty exercises with the drop policy', () => {
    const w = finishWorkout(sample(), T0 + 1, 'drop');
    expect(w.exercises).toHaveLength(1);
    expect(w.exercises[0]!.sets).toHaveLength(1);
  });

  it('completes sets with values using the complete policy', () => {
    const w = finishWorkout(sample(), T0 + 1, 'complete');
    expect(w.exercises[0]!.sets.filter((s) => s.completed)).toHaveLength(2);
    expect(incompleteSetCount(w)).toBe(4); // empty sets stay incomplete
  });

  it('keeps everything with the keep policy', () => {
    const w = finishWorkout(sample(), T0 + 1, 'keep');
    expect(w.exercises).toHaveLength(2);
  });

  it('never produces a negative duration', () => {
    const w = finishWorkout(startEmptyWorkout(T0), T0 - 1000);
    expect(workoutDurationMs(w)).toBe(0);
  });

  it('can change times of a past workout consistently', () => {
    const w = setWorkoutTimes(finishWorkout(sample(), T0 + 1), T0 - DAY, 30 * 60000, T0);
    expect(w.startedAt).toBe(T0 - DAY);
    expect(workoutDurationMs(w)).toBe(30 * 60000);
  });
});

describe('templates from workouts (FR-14)', () => {
  it('creates a template keeping exercise order and set counts', () => {
    let w = addExercise(startEmptyWorkout(T0), BENCH, {}, T0);
    w = addExercise(w, SQUAT, {}, T0);
    w = addSet(w, w.exercises[1]!.id, T0);
    const t = templateFromWorkout(w, ' Leg day ', T0);
    expect(t.name).toBe('Leg day');
    expect(t.exercises.map((e) => [e.exerciseId, e.plannedSets])).toEqual([
      [BENCH, 3],
      [SQUAT, 4],
    ]);
  });
});

describe('prefillSets', () => {
  it('ignores sessions after the given time', () => {
    const history = byId([workout(T0 + DAY, [{ exerciseId: BENCH, sets: [set(1, 200)] }])]);
    expect(prefillSets(history, BENCH, undefined, T0)[0]).toMatchObject({ reps: null, weight: null });
  });
});

describe('formatting', () => {
  it('formats durations and clocks', () => {
    expect(formatDuration(65 * 60000)).toBe('1 h 5 min');
    expect(formatDuration(59 * 1000)).toBe('0 min');
    expect(formatClock(65 * 1000)).toBe('1:05');
    expect(formatClock(3600 * 1000 + 5000)).toBe('1:00:05');
  });
});
