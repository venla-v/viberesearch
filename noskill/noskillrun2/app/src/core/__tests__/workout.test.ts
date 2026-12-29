import { describe, expect, it } from 'vitest';
import type { Template } from '../types';
import {
  addExercise, addSet, buildSets, cleanUp, completeAllSets, countIncompleteSets, durationMs, finishWorkout,
  formatClock, formatDuration, moveExercise, removeExercise, removeSet, startWorkout, toggleSetCompleted,
  updateSet, workoutToTemplate,
} from '../workout';
import { session, set, T0 } from './fixtures';

const history = [session(0, { bench: [set(8, 80), set(8, 80), set(6, 85)] }), session(-7, { bench: [set(10, 70)] })];

describe('starting and logging a workout', () => {
  it('starts an empty workout with start time recorded', () => {
    const w = startWorkout({ sessions: [], now: T0, name: 'Workout' });
    expect(w.exercises).toEqual([]);
    expect(w.startedAt).toBe(T0);
    expect(w.templateId).toBeNull();
  });

  it('starts from a template with planned sets, pre-filled from the last session', () => {
    const tpl: Template = {
      id: 't1', name: 'Push', createdAt: 0, updatedAt: 0,
      exercises: [
        { id: 'r1', exerciseId: 'bench', plannedSets: 4 },
        { id: 'r2', exerciseId: 'ohp', plannedSets: 2, targetReps: 10, targetWeightKg: 40 },
      ],
    };
    const w = startWorkout({ sessions: history, now: T0 + 1e9, name: 'x', template: tpl });
    expect(w.name).toBe('Push');
    expect(w.templateId).toBe('t1');
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['bench', 'ohp']);
    // 4 planned sets, values from last time; the 4th repeats the last previous set.
    expect(w.exercises[0].sets.map((s) => [s.reps, s.weightKg, s.completed])).toEqual([
      [8, 80, false], [8, 80, false], [6, 85, false], [6, 85, false],
    ]);
    // No history: targets are used.
    expect(w.exercises[1].sets.map((s) => [s.reps, s.weightKg])).toEqual([[10, 40], [10, 40]]);
  });

  it('adding an exercise pre-fills sets from last time (FR-18, FR-19)', () => {
    let w = startWorkout({ sessions: history, now: T0 + 1e9, name: 'W' });
    w = addExercise(w, 'bench', history);
    expect(w.exercises[0].sets.map((s) => [s.reps, s.weightKg])).toEqual([[8, 80], [8, 80], [6, 85]]);
    w = addExercise(w, 'new-exercise', history);
    expect(w.exercises[1].sets).toHaveLength(1);
    expect(w.exercises[1].sets[0]).toMatchObject({ reps: null, weightKg: null, completed: false });
  });

  it('builds sets ignoring the session being edited', () => {
    const s = history[0];
    const sets = buildSets('bench', history, undefined, s.id);
    expect(sets.map((x) => x.weightKg)).toEqual([70]);
  });

  it('adds, edits, completes and deletes sets', () => {
    let w = addExercise(startWorkout({ sessions: [], now: T0, name: 'W' }), 'squat', []);
    const row = w.exercises[0].id;
    const s1 = w.exercises[0].sets[0].id;
    w = updateSet(w, row, s1, { reps: 5, weightKg: 100 });
    w = toggleSetCompleted(w, row, s1);
    w = addSet(w, row);
    expect(w.exercises[0].sets[1]).toMatchObject({ reps: 5, weightKg: 100, completed: false });
    expect(w.exercises[0].sets[0].completed).toBe(true);
    w = toggleSetCompleted(w, row, s1);
    expect(w.exercises[0].sets[0].completed).toBe(false);
    w = removeSet(w, row, s1);
    expect(w.exercises[0].sets).toHaveLength(1);
  });

  it('adds, removes and reorders exercises regardless of how it was started', () => {
    let w = startWorkout({ sessions: [], now: T0, name: 'W' });
    w = addExercise(addExercise(addExercise(w, 'a', []), 'b', []), 'c', []);
    const [a, b, c] = w.exercises.map((e) => e.id);
    w = moveExercise(w, c, -1);
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['a', 'c', 'b']);
    w = moveExercise(w, a, -1); // already first: no change
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['a', 'c', 'b']);
    w = removeExercise(w, b);
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['a', 'c']);
  });

  it('counts and completes incomplete sets', () => {
    let w = addExercise(startWorkout({ sessions: [], now: T0, name: 'W' }), 'a', []);
    const row = w.exercises[0].id;
    w = updateSet(w, row, w.exercises[0].sets[0].id, { reps: 5, weightKg: 50 });
    w = addSet(w, row);
    expect(countIncompleteSets(w)).toBe(2);
    w = completeAllSets(w);
    expect(countIncompleteSets(w)).toBe(0);
  });

  it('finishing records end time and drops empty sets and exercises', () => {
    let w = startWorkout({ sessions: [], now: T0, name: '  ' });
    w = addExercise(addExercise(w, 'a', []), 'b', []);
    w = updateSet(w, w.exercises[0].id, w.exercises[0].sets[0].id, { reps: 5, weightKg: 50, completed: true });
    const s = finishWorkout(w, T0 + 45 * 60000);
    expect(s.endedAt).toBe(T0 + 45 * 60000);
    expect(durationMs(s)).toBe(45 * 60000);
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['a']);
    expect(s.name).toBe('Workout');
    expect(cleanUp(w).exercises).toHaveLength(1);
  });

  it('saves a workout as a template', () => {
    const t = workoutToTemplate(history[0], ' Bench day ', T0);
    expect(t.name).toBe('Bench day');
    expect(t.exercises).toMatchObject([{ exerciseId: 'bench', plannedSets: 3 }]);
  });

  it('formats durations', () => {
    expect(formatDuration(65 * 60000)).toBe('1 h 5 min');
    expect(formatDuration(59 * 60000)).toBe('59 min');
    expect(formatClock(3725000)).toBe('1:02:05');
    expect(formatClock(65000)).toBe('1:05');
  });
});
