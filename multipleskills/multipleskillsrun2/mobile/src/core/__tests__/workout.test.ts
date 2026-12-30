import { describe, expect, it } from 'vitest';
import {
  addExercise, addSet, completeSet, finishWorkout, formatClock, formatDuration, incompleteSetCount, move, moveExercise,
  removeExercise, removeSet, startEmptyWorkout, startFromTemplate, templateFromWorkout, updateSet, durationMs,
} from '../workout';
import type { Template } from '../types';
import { NOW, set, workout } from './helpers';

describe('logging a workout', () => {
  it('starts empty with the start time recorded', () => {
    const w = startEmptyWorkout('Workout', NOW);
    expect(w.startedAt).toBe(NOW);
    expect(w.endedAt).toBeUndefined();
    expect(w.exercises).toEqual([]);
  });

  it('adds, reorders and removes exercises', () => {
    let w = startEmptyWorkout('W', NOW);
    w = addExercise(w, 'a', [], NOW);
    w = addExercise(w, 'b', [], NOW);
    w = addExercise(w, 'c', [], NOW);
    w = moveExercise(w, w.exercises[2].id, -1, NOW);
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['a', 'c', 'b']);
    w = removeExercise(w, w.exercises[0].id, NOW);
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['c', 'b']);
  });

  it('logs, edits, completes and deletes sets', () => {
    let w = addExercise(startEmptyWorkout('W', NOW), 'squat', [], NOW);
    const weId = w.exercises[0].id;
    expect(w.exercises[0].sets).toHaveLength(1); // one empty set to start with
    const first = w.exercises[0].sets[0].id;
    w = updateSet(w, weId, first, { reps: 5, weightKg: 100 }, NOW);
    w = addSet(w, weId, NOW);
    const second = w.exercises[0].sets[1];
    expect(second).toMatchObject({ reps: 5, weightKg: 100, completed: false }); // copies last set
    w = updateSet(w, weId, first, { completed: true }, NOW);
    w = updateSet(w, weId, second.id, { weightKg: 105 }, NOW);
    expect(w.exercises[0].sets.map((s) => s.weightKg)).toEqual([100, 105]);
    expect(incompleteSetCount(w)).toBe(1);
    w = removeSet(w, weId, second.id, NOW);
    expect(w.exercises[0].sets).toHaveLength(1);
  });

  it('completing a set fills the next empty set with the same values', () => {
    let w = addExercise(startEmptyWorkout('W', NOW), 'squat', [], NOW);
    const weId = w.exercises[0].id;
    w = addSet(addSet(w, weId, NOW), weId, NOW); // three empty sets
    const [a, b, c] = w.exercises[0].sets;
    w = updateSet(w, weId, a.id, { reps: 5, weightKg: 100 }, NOW);
    w = updateSet(w, weId, c.id, { reps: 3 }, NOW);
    w = completeSet(w, weId, a.id, NOW);
    expect(w.exercises[0].sets.map((s) => [s.reps, s.weightKg, s.completed])).toEqual([[5, 100, true], [5, 100, false], [3, null, false]]);
    w = completeSet(w, weId, b.id, NOW);
    expect(w.exercises[0].sets[2]).toMatchObject({ reps: 3, weightKg: null }); // not empty: untouched
  });

  it('finishing records the end time and keeps only completed sets', () => {
    const w = workout(0, { a: [set(5, 100), set(5, 100, false)], b: [set(8, 20, false)] }, { endedAt: undefined });
    const done = finishWorkout(w, NOW + 3_600_000);
    expect(done.endedAt).toBe(NOW + 3_600_000);
    expect(durationMs(done)).toBe(3_600_000);
    expect(done.exercises).toHaveLength(1);
    expect(done.exercises[0].sets).toHaveLength(1);
  });

  it('starts from a template with planned sets and previous values', () => {
    const history = [workout(3, { squat: [set(5, 100), set(5, 102.5)] })];
    const tpl: Template = {
      id: 't', name: 'Legs', createdAt: 0, updatedAt: 0,
      exercises: [{ id: 'te1', exerciseId: 'squat', plannedSets: 3 }, { id: 'te2', exerciseId: 'curl', plannedSets: 2, targetReps: 10, targetWeightKg: 12 }],
    };
    const w = startFromTemplate(tpl, history, NOW);
    expect(w.templateId).toBe('t');
    expect(w.name).toBe('Legs');
    expect(w.exercises[0].sets.map((s) => [s.reps, s.weightKg])).toEqual([[5, 100], [5, 102.5], [5, 102.5]]);
    expect(w.exercises[1].sets.map((s) => [s.reps, s.weightKg])).toEqual([[10, 12], [10, 12]]);
    expect(w.exercises.flatMap((e) => e.sets).every((s) => !s.completed)).toBe(true);
  });

  it('saves a workout as a template', () => {
    const t = templateFromWorkout(workout(0, { a: [set(5, 1), set(5, 1)], b: [set(3, 1)] }), 'Mine', NOW);
    expect(t.name).toBe('Mine');
    expect(t.exercises.map((e) => [e.exerciseId, e.plannedSets])).toEqual([['a', 2], ['b', 1]]);
  });

  it('moves list items and ignores out-of-range moves', () => {
    expect(move([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(move([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
  });

  it('formats durations and clocks', () => {
    expect(formatDuration(65 * 60000)).toBe('1 h 5 min');
    expect(formatDuration(42 * 60000)).toBe('42 min');
    expect(formatClock(65_000)).toBe('1:05');
    expect(formatClock(3_725_000)).toBe('1:02:05');
  });
});
