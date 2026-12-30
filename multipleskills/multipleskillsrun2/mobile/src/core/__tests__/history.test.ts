import { describe, expect, it } from 'vitest';
import { exerciseHistory, lastPerformance, personalBests, prefillSets, recordsBeaten } from '../history';
import { addExercise, startEmptyWorkout } from '../workout';
import { NOW, set, workout } from './helpers';

describe('previous results', () => {
  const old = workout(10, { bench: [set(8, 60), set(8, 60)] });
  const recent = workout(3, { bench: [set(6, 70), set(5, 70), set(4, 70, false)], row: [set(10, 50)] });
  const unfinished = workout(0, { bench: [set(1, 200)] }, { endedAt: undefined });
  const all = [old, unfinished, recent];

  it('finds the most recent finished workout with that exercise, completed sets only', () => {
    const p = lastPerformance(all, 'bench')!;
    expect(p.workoutId).toBe(recent.id);
    expect(p.sets.map((s) => [s.reps, s.weightKg])).toEqual([[6, 70], [5, 70]]);
  });

  it('can skip the workout being edited', () => {
    expect(lastPerformance(all, 'bench', recent.id)!.workoutId).toBe(old.id);
  });

  it('returns null for an exercise never done', () => expect(lastPerformance(all, 'squat')).toBeNull());

  it('pre-fills new sets from last time when an exercise is added', () => {
    const w = addExercise(startEmptyWorkout('W', NOW), 'bench', all, NOW);
    expect(w.exercises[0].sets.map((s) => [s.reps, s.weightKg, s.completed])).toEqual([[6, 70, false], [5, 70, false]]);
  });

  it('creates one empty set when there is no history', () => {
    expect(prefillSets(null).map((s) => [s.reps, s.weightKg])).toEqual([[null, null]]);
  });

  it('lists the full history of an exercise, newest first', () => {
    const h = exerciseHistory(all, 'bench');
    expect(h.map((x) => x.workoutId)).toEqual([recent.id, old.id]);
    expect(h[0]).toMatchObject({ topSetKg: 70, totalReps: 11, volumeKg: 770 });
    expect(h[0].bestE1rmKg).toBeCloseTo(84, 5); // 70 × (1 + 6/30)
  });

  it('detects beaten personal bests', () => {
    const b = personalBests(all, 'bench');
    expect(b).toMatchObject({ maxWeightKg: 70, maxReps: 8 });
    expect(recordsBeaten(set(3, 75), b)).toEqual(['weight']);
    expect(recordsBeaten(set(8, 70), b)).toEqual(['e1rm']);
    expect(recordsBeaten(set(5, 60), b)).toEqual([]);
    expect(recordsBeaten(set(3, 75, false), b)).toEqual([]);
    expect(recordsBeaten(set(5, 100), personalBests([], 'bench'))).toEqual([]);
  });
});
