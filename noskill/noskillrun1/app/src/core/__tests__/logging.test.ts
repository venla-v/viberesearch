import {
  addExercise,
  addSet,
  deleteSet,
  duplicateTemplate,
  finishWorkout,
  moveExercise,
  moveItem,
  removeExercise,
  restoreSet,
  startEmptyWorkout,
  startWorkoutFromTemplate,
  templateAddExercise,
  templateFromWorkout,
  templateMoveExercise,
  templateRemoveExercise,
  createTemplate,
  toggleSetCompleted,
  updateSet,
  renameTemplate,
  elapsedSec,
  setWorkoutTimes,
  workoutSummary,
} from '../workout';
import { DAY, seqId, set, T0, workout } from './helpers';

const ctx = (now = T0) => ({ now, newId: seqId });

describe('starting workouts (FR-7, FR-11)', () => {
  it('starts an empty workout recording the start time', () => {
    const w = startEmptyWorkout(ctx());
    expect(w.exercises).toEqual([]);
    expect(w.startedAt).toBe(T0);
    expect(w.endedAt).toBeNull();
    expect(w.templateId).toBeNull();
  });

  it('starts from a template with exercises in template order, pre-filled from history', () => {
    const history = [workout(T0 - 3 * DAY, [['squat', [set(5, 100), set(5, 105)]]])];
    let t = createTemplate(ctx(), 'Legs', ['squat', 'leg-curl']);
    const w = startWorkoutFromTemplate(ctx(), t, history);
    expect(w.templateId).toBe(t.id);
    expect(w.name).toBe('Legs');
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['squat', 'leg-curl']);
    expect(w.exercises[0].sets.map((s) => [s.reps, s.weight, s.completed])).toEqual([
      [5, 100, false],
      [5, 105, false],
    ]);
    // never done before → one blank set
    expect(w.exercises[1].sets).toHaveLength(1);
    expect(w.exercises[1].sets[0].weight).toBeNull();
    t = renameTemplate(t, ctx(), 'Leg day');
    expect(t.name).toBe('Leg day');
  });

  it('uses planned sets and targets from the template when there is no history (FR-5)', () => {
    const t = createTemplate(ctx(), 'Push', ['bench']);
    t.exercises[0] = { ...t.exercises[0], plannedSets: 3, targetReps: 8, targetWeight: 60 };
    const w = startWorkoutFromTemplate(ctx(), t, []);
    expect(w.exercises[0].sets.map((s) => [s.reps, s.weight])).toEqual([
      [8, 60],
      [8, 60],
      [8, 60],
    ]);
  });
});

describe('editing a workout (FR-8, FR-9, FR-10)', () => {
  it('adds, reorders and removes exercises', () => {
    let w = startEmptyWorkout(ctx());
    w = addExercise(w, ctx(), 'a', []);
    w = addExercise(w, ctx(), 'b', []);
    w = addExercise(w, ctx(), 'c', []);
    w = moveExercise(w, ctx(), w.exercises[2].key, -2);
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['c', 'a', 'b']);
    // moving beyond the edge is a no-op
    const same = moveExercise(w, ctx(), w.exercises[0].key, -1);
    expect(same).toBe(w);
    w = removeExercise(w, ctx(), w.exercises[1].key);
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['c', 'b']);
  });

  it('logs, edits, completes and deletes sets', () => {
    let w = addExercise(startEmptyWorkout(ctx()), ctx(), 'bench', []);
    const key = w.exercises[0].key;
    const s1 = w.exercises[0].sets[0].id;
    w = updateSet(w, ctx(), key, s1, { reps: 8, weight: 60 });
    w = addSet(w, ctx(), key);
    const s2 = w.exercises[0].sets[1];
    expect([s2.reps, s2.weight, s2.completed]).toEqual([8, 60, false]); // copies last set
    w = toggleSetCompleted(w, ctx(), key, s1);
    expect(w.exercises[0].sets[0].completed).toBe(true);
    w = toggleSetCompleted(w, ctx(), key, s1);
    expect(w.exercises[0].sets[0].completed).toBe(false);
    const removed = w.exercises[0].sets[0];
    w = deleteSet(w, ctx(), key, s1);
    expect(w.exercises[0].sets.map((s) => s.id)).toEqual([s2.id]);
    w = restoreSet(w, ctx(), key, removed, 0);
    expect(w.exercises[0].sets.map((s) => s.id)).toEqual([s1, s2.id]);
  });

  it('rejects invalid values', () => {
    const w = addExercise(startEmptyWorkout(ctx()), ctx(), 'bench', []);
    const key = w.exercises[0].key;
    const id = w.exercises[0].sets[0].id;
    expect(() => updateSet(w, ctx(), key, id, { reps: -1 })).toThrow();
    expect(() => updateSet(w, ctx(), key, id, { reps: 2.5 })).toThrow();
    expect(() => updateSet(w, ctx(), key, id, { weight: NaN })).toThrow();
  });

  it('adding an exercise ignores the workout itself when looking up previous results', () => {
    let w = startEmptyWorkout(ctx());
    w = { ...w, endedAt: T0 + 1, exercises: [] };
    const res = addExercise(w, ctx(), 'x', [w]);
    expect(res.exercises[0].sets[0].reps).toBeNull();
  });
});

describe('finishing (FR-11, FR-12, FR-17)', () => {
  it('records end time and duration and drops empty sets', () => {
    let w = addExercise(startEmptyWorkout(ctx()), ctx(), 'bench', []);
    w = addExercise(w, ctx(), 'row', []);
    const key = w.exercises[0].key;
    w = updateSet(w, ctx(), key, w.exercises[0].sets[0].id, { reps: 5, weight: 80 });
    expect(elapsedSec(w, T0 + 90_000)).toBe(90);
    const done = finishWorkout(w, ctx(T0 + 45 * 60_000));
    expect(done.endedAt).toBe(T0 + 45 * 60_000);
    expect(done.durationSec).toBe(45 * 60);
    expect(done.exercises.map((e) => e.exerciseId)).toEqual(['bench']); // empty 'row' dropped
    expect(workoutSummary(done)).toEqual({ exercises: 1, sets: 1, reps: 5, volumeKg: 400 });
  });

  it('editing times keeps duration consistent', () => {
    const w = workout(T0, []);
    const e = setWorkoutTimes(w, ctx(), T0, T0 + 30 * 60_000);
    expect(e.durationSec).toBe(1800);
    expect(() => setWorkoutTimes(w, ctx(), T0, T0 - 1)).toThrow();
  });
});

describe('templates (FR-3, FR-4, FR-6, FR-14)', () => {
  it('requires a name', () => {
    expect(() => createTemplate(ctx(), '  ')).toThrow();
  });

  it('adds, reorders and removes exercises', () => {
    let t = createTemplate(ctx(), 'Full body');
    t = templateAddExercise(t, ctx(), 'a');
    t = templateAddExercise(t, ctx(), 'b');
    t = templateMoveExercise(t, ctx(), t.exercises[1].key, -1);
    expect(t.exercises.map((e) => e.exerciseId)).toEqual(['b', 'a']);
    t = templateRemoveExercise(t, ctx(), t.exercises[0].key);
    expect(t.exercises.map((e) => e.exerciseId)).toEqual(['a']);
  });

  it('duplicates with a unique name and new ids', () => {
    const t = createTemplate(ctx(), 'Push', ['bench']);
    const d1 = duplicateTemplate(t, ctx(), ['Push']);
    expect(d1.name).toBe('Push (copy)');
    expect(d1.id).not.toBe(t.id);
    expect(d1.exercises[0].key).not.toBe(t.exercises[0].key);
    const d2 = duplicateTemplate(t, ctx(), ['Push', 'Push (copy)']);
    expect(d2.name).toBe('Push (copy 2)');
  });

  it('creates a template from a workout', () => {
    const w = workout(T0, [
      ['a', [set(5, 50), set(5, 50)]],
      ['b', [set(10, 20)]],
    ]);
    const t = templateFromWorkout(w, ctx(), 'From workout');
    expect(t.exercises.map((e) => [e.exerciseId, e.plannedSets])).toEqual([
      ['a', 2],
      ['b', 1],
    ]);
  });

  it('moveItem handles bounds', () => {
    expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    const l = [1, 2];
    expect(moveItem(l, 0, 5)).toBe(l);
  });
});
