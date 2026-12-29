import {
  beatenRecords,
  exerciseHistory,
  finishedWorkouts,
  lastPerformance,
  performedSets,
  personalBests,
  prefillSets,
} from '../history';
import { DAY, seqId, set, T0, workout } from './helpers';

describe('history and previous results (FR-17, FR-18, FR-19, FR-22)', () => {
  const older = workout(T0, [['bench', [set(8, 60), set(8, 60)]]]);
  const newer = workout(T0 + 3 * DAY, [
    ['squat', [set(5, 100)]],
    ['bench', [set(6, 65), set(6, 65), set(5, 65)]],
  ]);
  const unfinished = workout(T0 + 5 * DAY, [['bench', [set(1, 200)]]], { endedAt: null });
  const deleted = workout(T0 + 6 * DAY, [['bench', [set(1, 300)]]], { deletedAt: T0 + 7 * DAY });
  const all = [older, unfinished, newer, deleted];

  it('lists finished, non-deleted workouts newest first', () => {
    expect(finishedWorkouts(all).map((w) => w.id)).toEqual([newer.id, older.id]);
  });

  it('finds the most recent performance of an exercise', () => {
    const last = lastPerformance(all, 'bench');
    expect(last?.workoutId).toBe(newer.id);
    expect(last?.sets.map((s) => [s.reps, s.weight])).toEqual([
      [6, 65],
      [6, 65],
      [5, 65],
    ]);
    expect(lastPerformance(all, 'bench', { excludeWorkoutId: newer.id })?.workoutId).toBe(older.id);
    expect(lastPerformance(all, 'bench', { before: newer.startedAt })?.workoutId).toBe(older.id);
    expect(lastPerformance(all, 'deadlift')).toBeNull();
  });

  it('returns full exercise history', () => {
    expect(exerciseHistory(all, 'bench').map((o) => o.workoutId)).toEqual([newer.id, older.id]);
    expect(exerciseHistory(all, 'squat')).toHaveLength(1);
  });

  it('combines sets when an exercise appears twice in one workout', () => {
    const w = workout(T0, [
      ['curl', [set(10, 10)]],
      ['curl', [set(8, 12)]],
    ]);
    expect(lastPerformance([w], 'curl')?.sets.map((s) => s.weight)).toEqual([10, 12]);
  });

  it('prefers completed sets but falls back to sets with data', () => {
    expect(performedSets([set(5, 50, true), set(5, 55, false), set(null, null, false)]).map((s) => s.weight)).toEqual([50]);
    expect(performedSets([set(5, 50, false), set(null, null, false)]).map((s) => s.weight)).toEqual([50]);
  });

  it('pre-fills new sets from previous values (FR-19)', () => {
    const prev = lastPerformance(all, 'bench');
    const sets = prefillSets(prev, undefined, seqId);
    expect(sets.map((s) => [s.reps, s.weight, s.completed])).toEqual([
      [6, 65, false],
      [6, 65, false],
      [5, 65, false],
    ]);
    // new ids, not shared with history
    expect(sets[0].id).not.toBe(prev!.sets[0].id);
    // planned set count longer than history repeats the last set
    expect(prefillSets(prev, { plannedSets: 4 }, seqId).map((s) => s.reps)).toEqual([6, 6, 5, 5]);
    // previous values win over template targets
    expect(prefillSets(prev, { plannedSets: 1, targetWeight: 70 }, seqId)[0].weight).toBe(65);
    // no history → single empty set, or targets
    expect(prefillSets(null, undefined, seqId)).toHaveLength(1);
    expect(prefillSets(null, { targetReps: 12 }, seqId)[0].reps).toBe(12);
  });
});

describe('personal bests (FR-20)', () => {
  const hist = exerciseHistory([workout(T0, [['bench', [set(5, 100), set(10, 80)]]])], 'bench');
  const bests = personalBests(hist);

  it('computes bests', () => {
    expect(bests.maxWeight).toBe(100);
    expect(bests.best1RM).toBeCloseTo(100 * (1 + 5 / 30));
  });

  it('detects beaten records', () => {
    expect(beatenRecords(set(1, 102.5), bests, true)).toEqual(['weight']);
    expect(beatenRecords(set(11, 80), bests, true)).toEqual(['reps']);
    expect(beatenRecords(set(6, 100), bests, true)).toEqual(['e1rm', 'reps']);
    expect(beatenRecords(set(5, 100), bests, true)).toEqual([]);
    expect(beatenRecords(set(3, 50), bests, true)).toEqual([]);
    expect(beatenRecords(set(5, 200), bests, false)).toEqual([]);
  });
});
