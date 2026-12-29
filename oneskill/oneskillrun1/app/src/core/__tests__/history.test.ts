import { describe, expect, it } from 'vitest';
import { exerciseHistory, finishedSessions, lastPerformance, personalBests, recordsBeaten } from '../history';
import { BUILT_IN_EXERCISES, isDuplicateExerciseName, searchExercises } from '../exerciseLibrary';
import { MUSCLE_GROUPS } from '../types';
import { at, session, set } from './fixtures';

describe('history', () => {
  const s1 = session(at(2026, 1, 1), [['bench', [set(8, 60)]], ['squat', [set(5, 100)]]]);
  const s2 = session(at(2026, 1, 5), [['bench', [set(8, 65), set(6, 70, false)]]]);
  const deleted = session(at(2026, 1, 6), [['bench', [set(1, 200)]]], { deleted: true });
  const inProgress = session(at(2026, 1, 7), [['bench', [set(1, 150)]]], { endedAt: undefined });
  const all = [s1, deleted, s2, inProgress];

  it('lists finished, non-deleted sessions newest first', () => {
    expect(finishedSessions(all).map((s) => s.id)).toEqual([s2.id, s1.id]);
  });

  it('returns the last performance with completed sets only', () => {
    const last = lastPerformance(all, 'bench');
    expect(last?.sessionId).toBe(s2.id);
    expect(last?.sets.map((x) => [x.reps, x.weightKg])).toEqual([[8, 65]]);
    expect(lastPerformance(all, 'squat')?.sessionId).toBe(s1.id);
    expect(lastPerformance(all, 'deadlift')).toBeNull();
  });

  it('can exclude a session and look before a time', () => {
    expect(lastPerformance(all, 'bench', { excludeSessionId: s2.id })?.sessionId).toBe(s1.id);
    expect(lastPerformance(all, 'bench', { before: at(2026, 1, 3) })?.sessionId).toBe(s1.id);
  });

  it('returns the full exercise history newest first', () => {
    expect(exerciseHistory(all, 'bench').map((p) => p.sessionId)).toEqual([s2.id, s1.id]);
  });

  it('computes personal bests and detects beaten records', () => {
    const bests = personalBests(all, 'bench');
    expect(bests).toMatchObject({ heaviestKg: 65, mostReps: 8 });
    expect(bests.bestE1rmKg).toBeCloseTo(65 * (1 + 8 / 30), 6);
    expect(recordsBeaten(set(8, 67.5), bests)).toEqual(['weight', 'e1rm']);
    expect(recordsBeaten(set(10, 60), bests)).toEqual(['reps']);
    expect(recordsBeaten(set(10, 70, false), bests)).toEqual([]);
    expect(recordsBeaten(set(10, 70), personalBests([], 'bench'))).toEqual([]);
  });
});

describe('exercise library (FR-1, FR-2)', () => {
  it('has 2–5 exercises per muscle group', () => {
    for (const g of MUSCLE_GROUPS) {
      const n = BUILT_IN_EXERCISES.filter((e) => e.muscleGroup === g).length;
      expect(n, g).toBeGreaterThanOrEqual(2);
      expect(n, g).toBeLessThanOrEqual(5);
    }
    expect(new Set(BUILT_IN_EXERCISES.map((e) => e.id)).size).toBe(BUILT_IN_EXERCISES.length);
  });

  it('searches by name case/diacritic-insensitively and filters by muscle group', () => {
    expect(searchExercises(BUILT_IN_EXERCISES, 'BENCH').map((e) => e.id)).toEqual(['bi-bench-press']);
    expect(searchExercises(BUILT_IN_EXERCISES, 'curl', 'biceps').length).toBe(3);
    expect(searchExercises(BUILT_IN_EXERCISES, 'curl', 'legs').map((e) => e.id)).toEqual(['bi-leg-curl']);
    expect(searchExercises(BUILT_IN_EXERCISES, 'dëadlift').length).toBe(2);
    expect(searchExercises(BUILT_IN_EXERCISES, '', 'core').length).toBe(3);
  });

  it('detects duplicate names and hides deleted custom exercises', () => {
    expect(isDuplicateExerciseName(BUILT_IN_EXERCISES, ' bench  press ')).toBe(true);
    const custom = { id: 'c1', name: 'Zercher Squat', muscleGroup: 'legs' as const, builtIn: false, updatedAt: 1, deleted: true };
    expect(searchExercises([...BUILT_IN_EXERCISES, custom], 'zercher')).toEqual([]);
  });
});
