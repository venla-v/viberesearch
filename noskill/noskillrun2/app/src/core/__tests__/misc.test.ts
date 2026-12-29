import { describe, expect, it } from 'vitest';
import { allExercises, BUILT_IN_EXERCISES, searchExercises, validateExerciseName, findExercise } from '../exercises';
import { MUSCLE_GROUPS } from '../types';
import type { Template } from '../types';
import { formatWeight, kgToUnit, parseNumber, unitToKg } from '../units';
import { addTemplateExercise, createTemplate, duplicateTemplate, moveTemplateExercise, removeTemplateExercise, updateTemplateExercise, liveTemplates } from '../templates';
import { csvCell, sessionsToCsv, bodyweightToCsv } from '../csv';
import { uid } from '../ids';
import { session, set, T0 } from './fixtures';

describe('exercise library', () => {
  it('has 2–5 exercises for every muscle group', () => {
    for (const g of MUSCLE_GROUPS) {
      const n = BUILT_IN_EXERCISES.filter((e) => e.muscleGroup === g).length;
      expect(n, g).toBeGreaterThanOrEqual(2);
      expect(n, g).toBeLessThanOrEqual(5);
    }
  });
  it('searches by name and filters by muscle group', () => {
    const list = allExercises({ c1: { id: 'c1', name: 'Zercher Squat', muscleGroup: 'legs', builtIn: false, updatedAt: 1 } });
    expect(searchExercises(list, 'bench').map((e) => e.name)).toEqual(['Bench Press', 'Dumbbell Bench Press', 'Incline Bench Press']);
    expect(searchExercises(list, 'SQUAT', 'legs').map((e) => e.name)).toEqual(['Squat', 'Zercher Squat']);
    expect(searchExercises(list, 'press db').length).toBe(0);
    expect(searchExercises(list, 'pushup').length).toBe(0);
    expect(searchExercises(list, 'push up').map((e) => e.name)).toEqual(['Push-up']);
    expect(searchExercises(list, '', 'core').length).toBe(3);
  });
  it('validates custom exercise names', () => {
    expect(validateExerciseName(' ', BUILT_IN_EXERCISES)).toBe('empty');
    expect(validateExerciseName('squat', BUILT_IN_EXERCISES)).toBe('duplicate');
    expect(validateExerciseName('Zercher Squat', BUILT_IN_EXERCISES)).toBeNull();
    expect(findExercise('builtin:squat', {})?.name).toBe('Squat');
  });
});

describe('units', () => {
  it('converts kg and lb', () => {
    expect(kgToUnit(100, 'lb')).toBeCloseTo(220.46, 2);
    expect(unitToKg(225, 'lb')).toBeCloseTo(102.06, 2);
    expect(formatWeight(unitToKg(135, 'lb'), 'lb')).toBe('135 lb');
    expect(formatWeight(82.5, 'kg')).toBe('82.5 kg');
    expect(formatWeight(null, 'kg')).toBe('–');
  });
  it('parses numbers with comma or dot', () => {
    expect(parseNumber('82,5')).toBe(82.5);
    expect(parseNumber(' 7 ')).toBe(7);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('-5')).toBeNull();
  });
});

describe('templates', () => {
  it('creates, edits, reorders, duplicates', () => {
    let t: Template = createTemplate(' Legs ', T0);
    expect(t.name).toBe('Legs');
    t = addTemplateExercise(addTemplateExercise(t, 'squat'), 'leg-press');
    const [a, b] = t.exercises.map((e) => e.id);
    t = moveTemplateExercise(t, b, -1);
    expect(t.exercises.map((e) => e.exerciseId)).toEqual(['leg-press', 'squat']);
    t = updateTemplateExercise(t, a, { plannedSets: 5, targetReps: 5 });
    expect(t.exercises[1]).toMatchObject({ plannedSets: 5, targetReps: 5 });
    const copy = duplicateTemplate(t, T0 + 1);
    expect(copy.id).not.toBe(t.id);
    expect(copy.name).toBe('Legs (copy)');
    expect(copy.exercises.map((e) => e.exerciseId)).toEqual(t.exercises.map((e) => e.exerciseId));
    expect(copy.exercises[0].id).not.toBe(t.exercises[0].id);
    t = removeTemplateExercise(t, a);
    expect(t.exercises).toHaveLength(1);
    expect(liveTemplates({ [t.id]: t, x: { ...copy, deleted: true } })).toHaveLength(1);
  });
});

describe('csv export', () => {
  it('escapes cells', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell(-5)).toBe('-5');
  });
  it('writes one row per set', () => {
    const s = session(0, { bench: [set(5, 100), set(3, 100, false)] }, 60, { name: 'Push, heavy' });
    const csv = sessionsToCsv([s], () => 'Bench Press', 'kg').trim().split('\r\n');
    expect(csv).toHaveLength(3);
    expect(csv[0]).toContain('weight_kg');
    expect(csv[1]).toContain('"Push, heavy"');
    expect(csv[1]).toContain('Bench Press,1,5,100,yes,116.7');
    expect(csv[2]).toContain(',no,');
    expect(bodyweightToCsv({ a: { id: 'a', date: '2026-01-01', weightKg: 80, updatedAt: 0 } }, 'lb')).toContain('2026-01-01,176.37');
  });
});

describe('ids', () => {
  it('generates unique uuids', () => {
    const ids = new Set(Array.from({ length: 1000 }, uid));
    expect(ids.size).toBe(1000);
    expect([...ids][0]).toMatch(/^[0-9a-f-]{36}$/);
  });
});
