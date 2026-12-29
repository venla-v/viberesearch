import { describe, expect, it } from 'vitest';
import { allExercises, BUILT_IN_EXERCISES, filterExercises, findExercise } from '../exerciseLibrary';
import { MUSCLE_GROUPS, type Exercise } from '../types';

describe('exercise library', () => {
  it('has 2-5 built-in exercises for every muscle group (FR-1)', () => {
    for (const g of MUSCLE_GROUPS) {
      const n = BUILT_IN_EXERCISES.filter((e) => e.muscleGroup === g).length;
      expect(n, g).toBeGreaterThanOrEqual(2);
      expect(n, g).toBeLessThanOrEqual(5);
    }
  });
  it('has unique ids', () => {
    expect(new Set(BUILT_IN_EXERCISES.map((e) => e.id)).size).toBe(BUILT_IN_EXERCISES.length);
  });
  it('searches by name case-insensitively and filters by group', () => {
    const list = allExercises({});
    expect(filterExercises(list, 'PRESS', null).map((e) => e.name)).toContain('Bench Press');
    expect(filterExercises(list, 'press', 'shoulders').every((e) => e.muscleGroup === 'shoulders')).toBe(true);
    expect(filterExercises(list, '', 'calves')).toHaveLength(2);
  });
  it('includes custom exercises but hides deleted ones; findExercise still resolves deleted ones (FR-2)', () => {
    const custom: Record<string, Exercise> = {
      c1: { id: 'c1', name: 'Zercher Squat', muscleGroup: 'quads', builtIn: false, createdAt: 1, updatedAt: 1 },
      c2: { id: 'c2', name: 'Old', muscleGroup: 'core', builtIn: false, createdAt: 1, updatedAt: 1, deleted: true },
    };
    const list = allExercises(custom);
    expect(list.map((e) => e.id)).toContain('c1');
    expect(list.map((e) => e.id)).not.toContain('c2');
    expect(findExercise(custom, 'c2')?.name).toBe('Old');
  });
});
