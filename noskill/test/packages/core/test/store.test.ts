import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { beatsPersonalBest, workoutCounts } from '../src';
import { createTestStore } from '../src/testing/nodeSqlite';

describe('exercises (FR-1, FR-2)', () => {
  it('seeds the built-in library and supports custom exercises', async () => {
    const s = await createTestStore();
    const before = (await s.listExercises()).length;
    expect(before).toBeGreaterThan(20);
    const ex = await s.createCustomExercise({ name: ' Zercher Squat ', muscleGroup: 'quads', equipment: 'barbell' });
    expect(ex.name).toBe('Zercher Squat');
    expect((await s.listExercises()).length).toBe(before + 1);
    await s.deleteCustomExercise(ex.id);
    expect((await s.listExercises()).length).toBe(before);
    expect((await s.getExercise(ex.id))?.name).toBe('Zercher Squat'); // still resolvable for history
    await s.deleteCustomExercise('bi-squat'); // built-ins can't be deleted
    expect(await s.getExercise('bi-squat')).not.toBeNull();
    await expect(s.createCustomExercise({ name: ' ', muscleGroup: 'quads', equipment: 'barbell' })).rejects.toThrow();
  });
});

describe('templates (FR-3..FR-6, TR-10)', () => {
  it('creates, reorders, edits, duplicates and deletes', async () => {
    const s = await createTestStore();
    const id = await s.createTemplate('Push', ['bi-bench-press', 'bi-overhead-press']);
    const te = await s.addTemplateExercise(id, 'bi-dip');
    let t = (await s.getTemplate(id))!;
    expect(t.exercises.map((e) => e.exercise.name)).toEqual(['Bench Press', 'Overhead Press', 'Dip']);
    expect(t.exercises[0]!.plannedSets).toBe(3);

    await s.reorderTemplateExercises(id, [te, t.exercises[0]!.id, t.exercises[1]!.id]);
    await s.updateTemplateExercise(te, { plannedSets: 4, targetReps: 10, targetWeightKg: 20 });
    await s.removeTemplateExercise(t.exercises[1]!.id);
    await s.renameTemplate(id, 'Push day');
    t = (await s.getTemplate(id))!;
    expect(t.name).toBe('Push day');
    expect(t.exercises.map((e) => [e.exercise.name, e.position])).toEqual([
      ['Dip', 0],
      ['Bench Press', 1],
    ]);
    expect(t.exercises[0]).toMatchObject({ plannedSets: 4, targetReps: 10, targetWeightKg: 20 });

    const copy = await s.duplicateTemplate(id);
    expect((await s.getTemplate(copy))!.name).toBe('Push day (copy)');
    expect((await s.getTemplate(copy))!.exercises).toHaveLength(2);

    const w = await s.startWorkout({ templateId: id, name: 'x' });
    await s.finishWorkout(w, 'complete');
    await s.deleteTemplate(id);
    expect(await s.getTemplate(id)).toBeNull();
    expect((await s.listTemplates()).map((x) => x.name)).toEqual(['Push day (copy)']);
    expect((await s.getWorkoutDetail(w))!.exercises).toHaveLength(2); // TR-10
  });
});

describe('workouts (FR-7..FR-14, FR-17..FR-21)', () => {
  it('logs a workout from a template, and pre-fills next time from previous results', async () => {
    let clock = Date.UTC(2026, 0, 5, 10);
    const s = await createTestStore({ now: () => clock });
    const tpl = await s.createTemplate('Legs', ['bi-squat']);
    await s.updateTemplateExercise((await s.getTemplate(tpl))!.exercises[0]!.id, { plannedSets: 2, targetReps: 5, targetWeightKg: 60 });

    const w1 = await s.startWorkout({ templateId: tpl, name: 'Workout' });
    expect((await s.getActiveWorkout())?.id).toBe(w1);
    let d = (await s.getWorkoutDetail(w1))!;
    expect(d.name).toBe('Legs');
    // No history yet → template targets
    expect(d.exercises[0]!.sets.map((x) => [x.reps, x.weightKg])).toEqual([
      [5, 60],
      [5, 60],
    ]);
    const [s1, s2] = d.exercises[0]!.sets;
    await s.updateSet(s1!.id, { reps: 5, weightKg: 100, completed: true });
    await s.updateSet(s2!.id, { reps: 4, weightKg: 100, completed: true });
    const s3 = await s.addSet(d.exercises[0]!.id);
    d = (await s.getWorkoutDetail(w1))!;
    expect(d.exercises[0]!.sets[2]).toMatchObject({ id: s3, reps: 4, weightKg: 100, completed: false });
    await s.deleteSet(s3);
    await s.updateWorkout(w1, { notes: 'Felt strong' });
    clock += 3600_000;
    await s.finishWorkout(w1);
    expect(await s.getActiveWorkout()).toBeNull();
    d = (await s.getWorkoutDetail(w1))!;
    expect(d.status).toBe('finished');
    expect(d.endedAt! - d.startedAt).toBeGreaterThanOrEqual(3600_000);
    expect(d.notes).toBe('Felt strong');

    // FR-18 previous results, FR-19 prefill
    clock += 3 * 86400_000;
    const w2 = await s.startWorkout({ templateId: tpl, name: 'Workout' });
    const prev = await s.getPreviousPerformance('bi-squat', w2);
    expect(prev?.workoutId).toBe(w1);
    expect(prev?.sets.map((x) => [x.reps, x.weightKg])).toEqual([
      [5, 100],
      [4, 100],
    ]);
    d = (await s.getWorkoutDetail(w2))!;
    expect(d.exercises[0]!.sets.map((x) => [x.reps, x.weightKg, x.completed])).toEqual([
      [5, 100, false],
      [4, 100, false],
    ]);

    // FR-8 add/remove/reorder during a workout
    const weBench = await s.addWorkoutExercise(w2, 'bi-bench-press');
    d = (await s.getWorkoutDetail(w2))!;
    expect(d.exercises[1]!.sets).toHaveLength(1);
    await s.reorderWorkoutExercises([weBench, d.exercises[0]!.id]);
    d = (await s.getWorkoutDetail(w2))!;
    expect(d.exercises.map((e) => e.exerciseId)).toEqual(['bi-bench-press', 'bi-squat']);
    await s.removeWorkoutExercise(weBench);
    d = (await s.getWorkoutDetail(w2))!;
    expect(d.exercises.map((e) => [e.exerciseId, e.position])).toEqual([['bi-squat', 0]]);

    // FR-20 personal bests exclude the current workout
    const bests = await s.getPersonalBests('bi-squat', w2);
    expect(beatsPersonalBest({ weightKg: 102.5, reps: 5 }, bests)).toContain('weight');

    // Finishing with uncompleted sets: remove them
    await s.updateSet(d.exercises[0]!.sets[0]!.id, { completed: true });
    expect(await s.countUncompletedSets(w2)).toBe(1);
    await s.finishWorkout(w2, 'remove');
    expect((await s.getWorkoutDetail(w2))!.exercises[0]!.sets).toHaveLength(1);

    // FR-21 browse, FR-22 exercise history, stats from stored data
    const list = await s.listWorkouts();
    expect(list.map((w) => w.id)).toEqual([w2, w1]);
    expect(list[1]).toMatchObject({ exerciseCount: 1, setCount: 2, exerciseNames: ['Squat'] });
    expect((await s.getExerciseHistory('bi-squat')).map((h) => h.workout.id)).toEqual([w2, w1]);
    expect(workoutCounts(await s.loadFinishedWorkouts(), 'all', clock).total).toBe(2);
    expect((await s.listUsedExercises()).map((e) => e.id)).toEqual(['bi-squat']);

    // Delete (FR-21)
    await s.deleteWorkout(w1);
    expect((await s.listWorkouts()).map((w) => w.id)).toEqual([w2]);
    expect((await s.getPreviousPerformance('bi-squat'))?.workoutId).toBe(w2);
  });

  it('empty workout, discard, and save as template (FR-7, FR-12, FR-14)', async () => {
    const s = await createTestStore();
    const w = await s.startWorkout({ name: 'Empty workout' });
    expect((await s.getWorkoutDetail(w))!.exercises).toHaveLength(0);
    await s.addWorkoutExercise(w, 'bi-deadlift');
    await s.addWorkoutExercise(w, 'bi-pull-up');
    const tpl = await s.saveWorkoutAsTemplate(w, 'Pull');
    expect((await s.getTemplate(tpl))!.exercises.map((e) => e.exerciseId)).toEqual(['bi-deadlift', 'bi-pull-up']);
    await s.deleteWorkout(w);
    expect(await s.getActiveWorkout()).toBeNull();
    expect(await s.listWorkouts()).toHaveLength(0);
  });

  it('keeps an unfinished workout across app restarts (FR-13, NFR-13)', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'gym-')), 'app.db');
    const a = await createTestStore({ path });
    const w = await a.startWorkout({ name: 'Empty workout' });
    const we = await a.addWorkoutExercise(w, 'bi-squat');
    const set = (await a.getWorkoutDetail(w))!.exercises[0]!.sets[0]!;
    await a.updateSet(set.id, { reps: 5, weightKg: 120, completed: true });
    // "Restart": a new connection to the same file
    const b = await createTestStore({ path });
    expect((await b.getActiveWorkout())?.id).toBe(w);
    expect((await b.getWorkoutDetail(w))!.exercises[0]).toMatchObject({ id: we });
    expect((await b.getWorkoutDetail(w))!.exercises[0]!.sets[0]).toMatchObject({ reps: 5, weightKg: 120, completed: true });
  });

  it('validates input', async () => {
    const s = await createTestStore();
    const w = await s.startWorkout({ name: 'W' });
    await expect(s.updateWorkout(w, { endedAt: 1 })).rejects.toThrow();
    await expect(s.createTemplate('  ')).rejects.toThrow();
    await s.addWorkoutExercise(w, 'bi-squat');
    const set = (await s.getWorkoutDetail(w))!.exercises[0]!.sets[0]!;
    await expect(s.updateSet(set.id, { reps: -1 })).rejects.toThrow();
    await expect(s.updateSet(set.id, { reps: 2.5 })).rejects.toThrow();
  });
});

describe('bodyweight and settings (FR-26, FR-33)', () => {
  it('logs one entry per date and stores units', async () => {
    const s = await createTestStore();
    await s.logBodyweight('2026-01-01', 80);
    await s.logBodyweight('2026-01-01', 79.5);
    await s.logBodyweight('2026-01-08', 79);
    const list = await s.listBodyweights();
    expect(list.map((b) => [b.date, b.weightKg])).toEqual([
      ['2026-01-08', 79],
      ['2026-01-01', 79.5],
    ]);
    await s.deleteBodyweight(list[0]!.id);
    expect(await s.listBodyweights()).toHaveLength(1);
    await expect(s.logBodyweight('2026-1-1', 80)).rejects.toThrow();

    expect((await s.getSettings()).units).toBe('kg');
    await s.updateSettings({ units: 'lb' });
    expect(await s.getSettings()).toMatchObject({ units: 'lb', restTimerSeconds: 90 });
  });

  it('clears all data (sign-out / account deletion)', async () => {
    const s = await createTestStore();
    await s.createTemplate('A');
    await s.logBodyweight('2026-01-01', 80);
    await s.updateSettings({ units: 'lb' });
    const device = await s.getMeta('deviceId');
    await s.clearAllData();
    expect(await s.listTemplates()).toHaveLength(0);
    expect(await s.listBodyweights()).toHaveLength(0);
    expect((await s.getSettings()).units).toBe('kg');
    expect((await s.listExercises()).length).toBeGreaterThan(20);
    expect(await s.getMeta('deviceId')).toBe(device);
    expect(await s.countDirty()).toBe(0);
  });
});
