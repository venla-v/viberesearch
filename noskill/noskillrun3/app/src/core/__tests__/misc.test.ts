import { describe, expect, it } from 'vitest';
import {
  allExercises,
  BUILT_IN_EXERCISES,
  findExercise,
  searchExercises,
  validateCustomExerciseName,
} from '../exerciseLibrary';
import { bodyweightToCsv, csvEscape, toJsonExport, workoutsToCsv } from '../exportData';
import { putBodyweight, putWorkout } from '../data';
import {
  addTemplateExercise,
  createTemplate,
  duplicateTemplate,
  moveTemplateExercise,
  removeTemplateExercise,
  updateTemplateExercise,
} from '../templates';
import { emptyData, MUSCLE_GROUPS, type Exercise } from '../types';
import { formatWeight, kgToUnit, parseNumberInput, unitToKg } from '../units';
import { fromDateKey, toDateKey } from '../dates';
import { set, T0, workout } from './helpers';

describe('exercise library (FR-1, FR-2)', () => {
  it('has 2–5 built-in exercises for every muscle group, with unique ids and names', () => {
    for (const g of MUSCLE_GROUPS) {
      const n = BUILT_IN_EXERCISES.filter((e) => e.muscleGroup === g).length;
      expect(n, g).toBeGreaterThanOrEqual(2);
      expect(n, g).toBeLessThanOrEqual(5);
    }
    expect(new Set(BUILT_IN_EXERCISES.map((e) => e.id)).size).toBe(BUILT_IN_EXERCISES.length);
    expect(new Set(BUILT_IN_EXERCISES.map((e) => e.name)).size).toBe(BUILT_IN_EXERCISES.length);
  });

  it('searches by name, case and order insensitive, and filters by muscle group', () => {
    const all = allExercises({});
    expect(searchExercises(all, 'bench', null).map((e) => e.id)).toEqual(
      expect.arrayContaining(['bi-bench-press', 'bi-incline-bench-press', 'bi-dumbbell-bench-press']),
    );
    expect(searchExercises(all, 'PRESS bench', 'chest').length).toBe(3);
    expect(
      searchExercises(all, 'press', 'shoulders')
        .map((e) => e.id)
        .sort(),
    ).toEqual(['bi-dumbbell-shoulder-press', 'bi-overhead-press']);
    expect(searchExercises(all, '', 'calves')).toHaveLength(2);
    expect(searchExercises(all, 'zzz', null)).toEqual([]);
  });

  it('includes custom exercises and hides archived ones', () => {
    const custom: Record<string, Exercise> = {
      c1: { id: 'c1', name: 'Zercher Squat', muscleGroup: 'legs', equipment: 'barbell', builtIn: false, updatedAt: 0 },
      c2: {
        id: 'c2',
        name: 'Old',
        muscleGroup: 'legs',
        equipment: 'barbell',
        builtIn: false,
        archived: true,
        updatedAt: 0,
      },
    };
    const all = allExercises(custom);
    expect(all.find((e) => e.id === 'c1')).toBeTruthy();
    expect(all.find((e) => e.id === 'c2')).toBeUndefined();
    expect(findExercise(custom, 'c2')?.name).toBe('Old'); // history still resolves names
  });

  it('validates custom exercise names', () => {
    const all = allExercises({});
    expect(validateCustomExerciseName('  ', all)).toBe('empty');
    expect(validateCustomExerciseName('bench press', all)).toBe('duplicate');
    expect(validateCustomExerciseName('x'.repeat(61), all)).toBe('tooLong');
    expect(validateCustomExerciseName('Landmine Press', all)).toBeNull();
  });
});

describe('templates (FR-3..FR-6)', () => {
  it('adds, reorders, edits and removes exercises', () => {
    let t = createTemplate(' Push ', T0);
    expect(t.name).toBe('Push');
    t = addTemplateExercise(t, 'bi-bench-press', T0);
    t = addTemplateExercise(t, 'bi-overhead-press', T0);
    t = addTemplateExercise(t, 'bi-dips', T0);
    const ids = t.exercises.map((e) => e.id);
    t = moveTemplateExercise(t, ids[2]!, -2, T0 + 1);
    expect(t.exercises.map((e) => e.exerciseId)).toEqual(['bi-dips', 'bi-bench-press', 'bi-overhead-press']);
    expect(moveTemplateExercise(t, ids[2]!, -1, T0)).toBe(t); // out of bounds: unchanged
    t = updateTemplateExercise(t, ids[0]!, { plannedSets: 50, targetReps: 8, targetWeight: 60 }, T0);
    expect(t.exercises[1]).toMatchObject({ plannedSets: 20, targetReps: 8, targetWeight: 60 });
    t = removeTemplateExercise(t, ids[1]!, T0);
    expect(t.exercises).toHaveLength(2);
  });

  it('duplicates with new ids', () => {
    const t = addTemplateExercise(createTemplate('Legs', T0), 'bi-squat', T0);
    const c = duplicateTemplate(t, T0 + 1);
    expect(c.id).not.toBe(t.id);
    expect(c.name).toBe('Legs (copy)');
    expect(c.exercises[0]!.id).not.toBe(t.exercises[0]!.id);
    expect(c.exercises[0]!.exerciseId).toBe('bi-squat');
  });
});

describe('units (FR-33)', () => {
  it('converts kg and lb both ways without drift', () => {
    expect(kgToUnit(100, 'lb')).toBeCloseTo(220.462, 3);
    expect(unitToKg(225, 'lb')).toBeCloseTo(102.058, 3);
    expect(kgToUnit(unitToKg(135, 'lb'), 'lb')).toBeCloseTo(135, 10);
    expect(formatWeight(unitToKg(135, 'lb'), 'lb')).toBe('135 lb');
    expect(formatWeight(62.5, 'kg')).toBe('62.5 kg');
    expect(formatWeight(null, 'kg')).toBe('–');
  });

  it('parses user input with comma or dot decimals', () => {
    expect(parseNumberInput('62,5')).toBe(62.5);
    expect(parseNumberInput(' 100 ')).toBe(100);
    expect(parseNumberInput('')).toBeNull();
    expect(parseNumberInput('-5')).toBeNull();
    expect(parseNumberInput('abc')).toBeNull();
    expect(parseNumberInput('.')).toBeNull();
  });
});

describe('dates', () => {
  it('round-trips date keys and rejects invalid dates', () => {
    expect(toDateKey(T0)).toBe('2026-01-05');
    expect(fromDateKey('2026-01-05')).toBe(Date.UTC(2026, 0, 5));
    expect(fromDateKey('2026-02-30')).toBeNull();
    expect(fromDateKey('5.1.2026')).toBeNull();
  });
});

describe('export (FR-34)', () => {
  it('escapes CSV values and neutralises formulas', () => {
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvEscape(null)).toBe('');
  });

  it('exports one row per set in the chosen unit', () => {
    let d = putWorkout(
      emptyData(),
      workout(T0, [{ exerciseId: 'bi-squat', sets: [set(5, 100), set(5, 102.5, false)] }], {
        name: 'Legs, heavy',
        durationMin: 42,
      }),
    );
    d = putBodyweight(d, { id: 'b', date: '2026-01-05', weight: 80, updatedAt: 1 });
    const csv = workoutsToCsv(d, 'kg').trim().split('\n');
    expect(csv).toHaveLength(3);
    expect(csv[0]).toContain('weight_kg');
    expect(csv[1]).toContain('"Legs, heavy",2026-01-05');
    expect(csv[1]).toContain(',42,Squat,legs,1,5,100,yes');
    expect(csv[2]).toContain(',2,5,102.5,no');
    expect(workoutsToCsv(d, 'lb')).toContain(',1,5,220.46,yes');
    expect(bodyweightToCsv(d, 'kg')).toBe('date,weight_kg\n2026-01-05,80\n');
    const json = JSON.parse(toJsonExport(d, T0));
    expect(json.workouts).toHaveLength(1);
    expect(json.bodyweight).toHaveLength(1);
  });
});

describe('demo data', () => {
  it('generates history that is eligible for a prediction', async () => {
    const { generateDemoData } = await import('../demoData');
    const { exerciseProgress } = await import('../stats');
    const { defaultPredictor } = await import('../prediction');
    const d = generateDemoData(emptyData(), T0, 12);
    expect(Object.keys(d.workouts).length).toBeGreaterThanOrEqual(30);
    expect(Object.keys(d.templates)).toHaveLength(2);
    const pts = exerciseProgress(d.workouts, 'bi-squat').map((p) => ({ t: p.t, value: p.topSet }));
    const r = defaultPredictor.predict(pts, { now: T0, horizonDays: 56 });
    expect(r.eligible).toBe(true);
    expect(r.slopePer30Days).toBeGreaterThan(5);
  });
});
