import { beforeEach, describe, expect, it } from 'vitest';
import {
  addExercise,
  addSet,
  completeAllSets,
  createEmptySession,
  finishSession,
  formatDuration,
  moveExercise,
  prefillSets,
  removeExercise,
  removeSet,
  sessionDurationMs,
  startFromTemplate,
  toggleSetCompleted,
  updateSet,
} from '../workout';
import type { WorkoutTemplate } from '../types';
import { DAY, NOW, session, set, useDeterministicIds } from './fixtures';

beforeEach(useDeterministicIds);

const history = [
  session('old', NOW - 10 * DAY, [{ exerciseId: 'bench', sets: [set(5, 80), set(5, 80)] }]),
  session('last', NOW - 3 * DAY, [{ exerciseId: 'bench', sets: [set(8, 60), set(8, 60), set(6, 60), set(10, 40, false)] }]),
];

describe('logging a workout', () => {
  it('starts an empty workout recording the start time (FR-7, FR-11)', () => {
    const s = createEmptySession(NOW);
    expect(s.startedAt).toBe(NOW);
    expect(s.endedAt).toBeUndefined();
    expect(s.exercises).toEqual([]);
  });

  it('adds an exercise pre-filled from the last time it was done (FR-18, FR-19)', () => {
    const s = addExercise(createEmptySession(NOW), 'bench', history, NOW);
    expect(s.exercises).toHaveLength(1);
    const sets = s.exercises[0].sets;
    // Uses the most recent session, and only its completed sets.
    expect(sets.map((x) => [x.reps, x.weightKg])).toEqual([
      [8, 60],
      [8, 60],
      [6, 60],
    ]);
    expect(sets.every((x) => !x.completed)).toBe(true);
  });

  it('adds one empty set for a never-done exercise', () => {
    const s = addExercise(createEmptySession(NOW), 'squat', history, NOW);
    expect(s.exercises[0].sets).toHaveLength(1);
    expect(s.exercises[0].sets[0]).toMatchObject({ reps: 0, weightKg: 0, completed: false });
  });

  it('logs, edits, completes and deletes sets (FR-9, FR-10)', () => {
    let s = addExercise(createEmptySession(NOW), 'squat', [], NOW);
    const exId = s.exercises[0].id;
    const firstSet = s.exercises[0].sets[0].id;
    s = updateSet(s, exId, firstSet, { reps: 5, weightKg: 100 }, NOW + 1);
    s = toggleSetCompleted(s, exId, firstSet, NOW + 2);
    s = addSet(s, exId, NOW + 3);
    expect(s.exercises[0].sets).toHaveLength(2);
    // New set copies the previous one for quick logging.
    expect(s.exercises[0].sets[1]).toMatchObject({ reps: 5, weightKg: 100, completed: false });
    expect(s.exercises[0].sets[0].completed).toBe(true);
    s = removeSet(s, exId, firstSet, NOW + 4);
    expect(s.exercises[0].sets).toHaveLength(1);
    expect(s.updatedAt).toBe(NOW + 4);
  });

  it('sanitises invalid reps/weight', () => {
    let s = addExercise(createEmptySession(NOW), 'squat', [], NOW);
    const e = s.exercises[0];
    s = updateSet(s, e.id, e.sets[0].id, { reps: -3.4, weightKg: NaN }, NOW);
    expect(s.exercises[0].sets[0]).toMatchObject({ reps: 0, weightKg: 0 });
  });

  it('reorders and removes exercises (FR-8)', () => {
    let s = createEmptySession(NOW);
    s = addExercise(s, 'a', [], NOW);
    s = addExercise(s, 'b', [], NOW);
    s = addExercise(s, 'c', [], NOW);
    const ids = s.exercises.map((e) => e.id);
    s = moveExercise(s, ids[2], -1, NOW);
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['a', 'c', 'b']);
    expect(moveExercise(s, s.exercises[0].id, -1, NOW)).toBe(s); // already first
    s = removeExercise(s, ids[0], NOW);
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['c', 'b']);
  });

  it('finishing records end time and drops uncompleted sets and empty exercises (FR-11, FR-12)', () => {
    let s = createEmptySession(NOW);
    s = addExercise(s, 'bench', history, NOW);
    s = addExercise(s, 'squat', history, NOW);
    const bench = s.exercises[0];
    s = toggleSetCompleted(s, bench.id, bench.sets[0].id, NOW);
    const done = finishSession(s, NOW + 45 * 60 * 1000);
    expect(done.endedAt).toBe(NOW + 45 * 60 * 1000);
    expect(sessionDurationMs(done)).toBe(45 * 60 * 1000);
    expect(done.exercises).toHaveLength(1);
    expect(done.exercises[0].sets).toHaveLength(1);
  });

  it('completeAllSets marks every set with reps as done', () => {
    let s = addExercise(createEmptySession(NOW), 'bench', history, NOW);
    s = addExercise(s, 'squat', history, NOW); // reps 0 → stays incomplete
    s = completeAllSets(s, NOW);
    expect(s.exercises[0].sets.every((x) => x.completed)).toBe(true);
    expect(s.exercises[1].sets[0].completed).toBe(false);
  });

  it('formats durations', () => {
    expect(formatDuration(65_000)).toBe('1:05');
    expect(formatDuration(3_725_000)).toBe('1:02:05');
  });
});

describe('starting from a template', () => {
  const template: WorkoutTemplate = {
    id: 't1',
    name: 'Push day',
    createdAt: 0,
    updatedAt: 0,
    exercises: [
      { id: 'r1', exerciseId: 'bench', plannedSets: 2 },
      { id: 'r2', exerciseId: 'ohp', plannedSets: 3, targetReps: 8, targetWeightKg: 40 },
    ],
  };

  it('pre-fills from history but respects planned set count (FR-5, FR-19)', () => {
    const s = startFromTemplate(template, history, NOW);
    expect(s.templateId).toBe('t1');
    expect(s.name).toBe('Push day');
    expect(s.exercises[0].sets.map((x) => x.reps)).toEqual([8, 8]);
    // No history for ohp → uses template targets.
    expect(s.exercises[1].sets).toHaveLength(3);
    expect(s.exercises[1].sets[0]).toMatchObject({ reps: 8, weightKg: 40 });
  });

  it('extends previous sets when more sets are planned', () => {
    const sets = prefillSets(history, 'bench', { plannedSets: 5 });
    expect(sets.map((x) => x.reps)).toEqual([8, 8, 6, 6, 6]);
  });
});
