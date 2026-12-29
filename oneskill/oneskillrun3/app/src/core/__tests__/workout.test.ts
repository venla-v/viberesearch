import {
  addExercise,
  addSet,
  addTemplateExercise,
  countIncompleteSets,
  createEmptyWorkout,
  createTemplate,
  createWorkoutFromTemplate,
  deleteSet,
  duplicateTemplate,
  finishWorkout,
  formatClock,
  formatDuration,
  moveExercise,
  moveTemplateExercise,
  removeExercise,
  removeTemplateExercise,
  templateFromWorkout,
  toggleSetCompleted,
  updateSet,
  updateTemplateExercise,
  workoutDuration,
} from '../workout';
import { set, T0, workout } from './fixtures';

const history = [workout('old', T0 - 7 * 86400000, [{ exerciseId: 'bi-squat', sets: [set(100, 5), set(100, 5), set(95, 6)] }])];

describe('logging a workout', () => {
  it('starts an empty workout with the start time recorded and no end time', () => {
    const w = createEmptyWorkout(T0);
    expect(w.startedAt).toBe(T0);
    expect(w.endedAt).toBeNull();
    expect(w.exercises).toEqual([]);
    expect(w.templateId).toBeNull();
  });

  it('adds an exercise pre-filled from last time', () => {
    const w = addExercise(createEmptyWorkout(T0), 'bi-squat', history, T0 + 1);
    expect(w.exercises).toHaveLength(1);
    expect(w.exercises[0].sets.map((s) => [s.weightKg, s.reps, s.completed])).toEqual([
      [100, 5, false],
      [100, 5, false],
      [95, 6, false],
    ]);
    expect(w.updatedAt).toBe(T0 + 1);
  });

  it('adds an exercise never done before with one blank set', () => {
    const w = addExercise(createEmptyWorkout(T0), 'bi-bench-press', history, T0);
    expect(w.exercises[0].sets).toHaveLength(1);
    expect(w.exercises[0].sets[0]).toMatchObject({ reps: 0, weightKg: 0, completed: false });
  });

  it('adds, edits, completes and deletes sets', () => {
    let w = addExercise(createEmptyWorkout(T0), 'bi-bench-press', [], T0);
    const key = w.exercises[0].key;
    const first = w.exercises[0].sets[0].id;
    w = updateSet(w, key, first, { reps: 8, weightKg: 60 }, T0);
    w = addSet(w, key, T0);
    expect(w.exercises[0].sets[1]).toMatchObject({ reps: 8, weightKg: 60, completed: false });
    w = toggleSetCompleted(w, key, first, T0);
    expect(w.exercises[0].sets[0].completed).toBe(true);
    expect(countIncompleteSets(w)).toBe(1);
    w = deleteSet(w, key, first, T0);
    expect(w.exercises[0].sets).toHaveLength(1);
  });

  it('sanitises invalid set values', () => {
    let w = addExercise(createEmptyWorkout(T0), 'x', [], T0);
    const { key, sets } = w.exercises[0];
    w = updateSet(w, key, sets[0].id, { reps: -3.6, weightKg: NaN }, T0);
    expect(w.exercises[0].sets[0]).toMatchObject({ reps: 0, weightKg: 0 });
    w = updateSet(w, key, sets[0].id, { reps: 7.6 }, T0);
    expect(w.exercises[0].sets[0].reps).toBe(8);
  });

  it('reorders and removes exercises, regardless of how the workout started', () => {
    let w = createEmptyWorkout(T0);
    w = addExercise(w, 'a', [], T0);
    w = addExercise(w, 'b', [], T0);
    w = addExercise(w, 'c', [], T0);
    const [a, , c] = w.exercises.map((e) => e.key);
    w = moveExercise(w, c, -2, T0);
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['c', 'a', 'b']);
    expect(moveExercise(w, c, -1, T0)).toBe(w); // already first: no-op
    w = removeExercise(w, a, T0);
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['c', 'b']);
  });

  it('finishing records end time and keeps only completed sets', () => {
    let w = createEmptyWorkout(T0);
    w = addExercise(w, 'a', [], T0);
    w = addExercise(w, 'b', [], T0);
    const ka = w.exercises[0].key;
    w = addSet(w, ka, T0, true);
    const done = finishWorkout(w, T0 + 45 * 60000);
    expect(done.endedAt).toBe(T0 + 45 * 60000);
    expect(done.exercises).toHaveLength(1);
    expect(done.exercises[0].sets).toHaveLength(1);
    expect(workoutDuration(done, T0 + 999999999)).toBe(45 * 60000);
  });

  it('end time is never before start time (clock changes)', () => {
    const w = finishWorkout(createEmptyWorkout(T0), T0 - 1000);
    expect(w.endedAt).toBe(T0);
  });

  it('reports elapsed time for an active workout', () => {
    const w = createEmptyWorkout(T0);
    expect(workoutDuration(w, T0 + 5000)).toBe(5000);
    expect(formatClock(3723000)).toBe('1:02:03');
    expect(formatClock(65000)).toBe('1:05');
    expect(formatDuration(95 * 60000)).toBe('1 h 35 min');
    expect(formatDuration(30 * 60000)).toBe('30 min');
  });
});

describe('templates', () => {
  it('creates, edits, reorders and removes template exercises', () => {
    let t = createTemplate('  Push day ', T0);
    expect(t.name).toBe('Push day');
    t = addTemplateExercise(t, 'bi-bench-press', T0);
    t = addTemplateExercise(t, 'bi-overhead-press', T0);
    const [k1, k2] = t.exercises.map((e) => e.key);
    t = moveTemplateExercise(t, k2, -1, T0);
    expect(t.exercises.map((e) => e.exerciseId)).toEqual(['bi-overhead-press', 'bi-bench-press']);
    t = updateTemplateExercise(t, k1, { plannedSets: 5, targetReps: 5, targetWeightKg: 80 }, T0);
    expect(t.exercises[1]).toMatchObject({ plannedSets: 5, targetReps: 5, targetWeightKg: 80 });
    t = removeTemplateExercise(t, k2, T0);
    expect(t.exercises).toHaveLength(1);
  });

  it('duplicates with a new id and new entry keys', () => {
    let t = addTemplateExercise(createTemplate('Legs', T0), 'bi-squat', T0);
    const d = duplicateTemplate(t, T0 + 1);
    expect(d.id).not.toBe(t.id);
    expect(d.name).toBe('Legs (copy)');
    expect(d.exercises[0].exerciseId).toBe('bi-squat');
    expect(d.exercises[0].key).not.toBe(t.exercises[0].key);
  });

  it('starting from a template uses planned sets and previous values', () => {
    let t = addTemplateExercise(createTemplate('Legs', T0), 'bi-squat', T0);
    t = addTemplateExercise(t, 'bi-leg-press', T0);
    t = updateTemplateExercise(t, t.exercises[0].key, { plannedSets: 2 }, T0);
    t = updateTemplateExercise(t, t.exercises[1].key, { plannedSets: 2, targetReps: 10, targetWeightKg: 150 }, T0);
    const w = createWorkoutFromTemplate(t, history, T0);
    expect(w.templateId).toBe(t.id);
    expect(w.name).toBe('Legs');
    expect(w.exercises[0].sets.map((s) => [s.weightKg, s.reps])).toEqual([
      [100, 5],
      [100, 5],
    ]);
    expect(w.exercises[1].sets.map((s) => [s.weightKg, s.reps])).toEqual([
      [150, 10],
      [150, 10],
    ]);
  });

  it('saves a workout as a template', () => {
    const w = workout('w', T0, [{ exerciseId: 'bi-squat', sets: [set(1, 1), set(1, 1)] }]);
    const t = templateFromWorkout(w, 'My legs', T0);
    expect(t.name).toBe('My legs');
    expect(t.exercises).toEqual([expect.objectContaining({ exerciseId: 'bi-squat', plannedSets: 2 })]);
  });
});
