import { describe, expect, it } from 'vitest';
import {
  addExercise,
  addSet,
  countCompletedSets,
  createEmptySession,
  createSessionFromTemplate,
  deleteSet,
  finishSession,
  formatClock,
  formatDuration,
  moveExercise,
  prefillSets,
  removeExercise,
  sessionDurationMs,
  toggleSetCompleted,
  updateSet,
} from '../workout';
import { createTemplate, duplicateTemplate, moveTemplateExercise, templateFromSession, validateTemplateName } from '../templates';
import { at, session, set } from './fixtures';

const clock = (t: number) => () => t;

describe('workout logging', () => {
  it('starts an empty workout with the start time recorded', () => {
    const s = createEmptySession('Workout', clock(1000));
    expect(s.startedAt).toBe(1000);
    expect(s.endedAt).toBeUndefined();
    expect(s.exercises).toEqual([]);
  });

  it('adds, reorders and removes exercises', () => {
    let s = createEmptySession('W', clock(0));
    s = addExercise(s, 'a', [], clock(1));
    s = addExercise(s, 'b', [], clock(2));
    s = addExercise(s, 'c', [], clock(3));
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['a', 'b', 'c']);
    s = moveExercise(s, 2, 0, clock(4));
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['c', 'a', 'b']);
    expect(s.updatedAt).toBe(4);
    s = removeExercise(s, s.exercises[1].id, clock(5));
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['c', 'b']);
    expect(moveExercise(s, 0, 5)).toBe(s);
  });

  it('logs, edits, completes and deletes sets', () => {
    let s = addExercise(createEmptySession('W'), 'bench', []);
    const exId = s.exercises[0].id;
    expect(s.exercises[0].sets).toHaveLength(1);
    const firstSet = s.exercises[0].sets[0].id;
    s = updateSet(s, exId, firstSet, { reps: 8, weightKg: 60 });
    s = toggleSetCompleted(s, exId, firstSet);
    expect(s.exercises[0].sets[0]).toMatchObject({ reps: 8, weightKg: 60, completed: true });
    s = addSet(s, exId);
    // New set copies the last values so the user only adjusts what changed.
    expect(s.exercises[0].sets[1]).toMatchObject({ reps: 8, weightKg: 60, completed: false });
    expect(countCompletedSets(s)).toBe(1);
    s = deleteSet(s, exId, firstSet);
    expect(s.exercises[0].sets).toHaveLength(1);
    s = toggleSetCompleted(s, exId, s.exercises[0].sets[0].id);
    s = toggleSetCompleted(s, exId, s.exercises[0].sets[0].id);
    expect(s.exercises[0].sets[0].completed).toBe(false);
  });

  it('finishing records end time and duration and drops blank sets/exercises', () => {
    let s = createEmptySession('W', clock(at(2026, 3, 1, 18)));
    s = addExercise(s, 'bench', []);
    s = addExercise(s, 'squat', []);
    const bench = s.exercises[0];
    s = updateSet(s, bench.id, bench.sets[0].id, { reps: 5, weightKg: 100, completed: true });
    s = addSet(s, bench.id);
    s = updateSet(s, bench.id, s.exercises[0].sets[1].id, { reps: null, weightKg: null });
    const done = finishSession(s, clock(at(2026, 3, 1, 19, 15)));
    expect(done.endedAt).toBe(at(2026, 3, 1, 19, 15));
    expect(done.exercises).toHaveLength(1);
    expect(done.exercises[0].sets).toHaveLength(1);
    expect(sessionDurationMs(done)).toBe(75 * 60 * 1000);
  });

  it('formats durations', () => {
    expect(formatDuration(75 * 60 * 1000)).toBe('1 h 15 min');
    expect(formatDuration(42 * 60 * 1000 + 59 * 1000)).toBe('42 min');
    expect(formatClock(65 * 60 * 1000 + 9000)).toBe('1:05:09');
    expect(formatClock(309 * 1000)).toBe('5:09');
  });
});

describe('previous results pre-fill (FR-18/FR-19)', () => {
  const history = [
    session(at(2026, 1, 1), [['bench', [set(8, 60), set(8, 60), set(6, 62.5)]]]),
    session(at(2026, 1, 8), [['bench', [set(8, 62.5), set(7, 62.5), set(5, 65, false)]]]),
  ];

  it('copies sets, reps and weights from the last time, uncompleted', () => {
    const sets = prefillSets(history, 'bench');
    // Last session had only 2 completed sets.
    expect(sets.map((x) => [x.reps, x.weightKg, x.completed])).toEqual([
      [8, 62.5, false],
      [7, 62.5, false],
    ]);
  });

  it('uses the template plan for set count and repeats the last previous set', () => {
    const sets = prefillSets(history, 'bench', { plannedSets: 4 });
    expect(sets.map((x) => x.weightKg)).toEqual([62.5, 62.5, 62.5, 62.5]);
    expect(sets.map((x) => x.reps)).toEqual([8, 7, 7, 7]);
  });

  it('falls back to template targets, then to one empty set', () => {
    expect(prefillSets([], 'bench', { plannedSets: 2, targetReps: 10, targetWeightKg: 40 }).map((x) => [x.reps, x.weightKg])).toEqual([
      [10, 40],
      [10, 40],
    ]);
    expect(prefillSets([], 'bench').map((x) => [x.reps, x.weightKg])).toEqual([[null, null]]);
  });

  it('starting from a template creates exercises in template order with prefilled sets', () => {
    const tpl = createTemplate('Push', ['bench', 'ohp']);
    const s = createSessionFromTemplate(tpl, history);
    expect(s.templateId).toBe(tpl.id);
    expect(s.name).toBe('Push');
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['bench', 'ohp']);
    expect(s.exercises[0].sets).toHaveLength(3);
    expect(s.exercises[0].sets[0].weightKg).toBe(62.5);
    expect(s.exercises[1].sets[0].weightKg).toBeNull();
  });

  it('when editing an old workout, only earlier results are used for pre-fill', () => {
    const old = { ...createEmptySession('Old', clock(at(2026, 1, 4))), endedAt: at(2026, 1, 4, 19) };
    const s = addExercise(old, 'bench', history);
    // history has 1 Jan (60 kg) and 8 Jan (62.5 kg): only 1 Jan is before 4 Jan.
    expect(s.exercises[0].sets.map((x) => x.weightKg)).toEqual([60, 60, 62.5]);
  });

  it('ignores the in-progress session itself when adding an exercise again', () => {
    let s = createEmptySession('W');
    s = addExercise(s, 'bench', history);
    expect(s.exercises[0].sets[0].weightKg).toBe(62.5);
  });
});

describe('templates', () => {
  it('validates names', () => {
    expect(validateTemplateName('  ')).toBe('empty');
    expect(validateTemplateName('x'.repeat(61))).toBe('tooLong');
    expect(validateTemplateName('Legs')).toBeNull();
  });
  it('duplicates with fresh ids and reorders', () => {
    const t = createTemplate('Push', ['a', 'b']);
    const d = duplicateTemplate(t, 'Push (copy)');
    expect(d.id).not.toBe(t.id);
    expect(d.exercises.map((e) => e.exerciseId)).toEqual(['a', 'b']);
    expect(d.exercises[0].id).not.toBe(t.exercises[0].id);
    expect(moveTemplateExercise(t, 1, 0).exercises.map((e) => e.exerciseId)).toEqual(['b', 'a']);
  });
  it('creates a template from a workout', () => {
    const s = session(at(2026, 1, 1), [['bench', [set(8, 60), set(6, 70)]]]);
    const t = templateFromSession(s, 'From workout');
    expect(t.exercises[0]).toMatchObject({ exerciseId: 'bench', plannedSets: 2, targetReps: 6, targetWeightKg: 70 });
  });
});
