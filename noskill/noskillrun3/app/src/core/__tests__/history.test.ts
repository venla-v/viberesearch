import { describe, expect, it } from 'vitest';
import {
  exerciseHistory,
  lastPerformance,
  personalBests,
  recentlyUsedExerciseIds,
  recordsBeaten,
  sortedHistory,
  summariseSets,
} from '../history';
import { byId, DAY, set, T0, workout } from './helpers';

const BENCH = 'bi-bench-press';
const ROW = 'bi-barbell-row';

describe('previous results (FR-18)', () => {
  const old = workout(T0 - 14 * DAY, [{ exerciseId: BENCH, sets: [set(8, 60)] }], { id: 'old' });
  const recent = workout(T0 - 7 * DAY, [{ exerciseId: BENCH, sets: [set(8, 62.5), set(7, 62.5)] }], { id: 'recent' });
  const otherExercise = workout(T0 - 2 * DAY, [{ exerciseId: ROW, sets: [set(10, 50)] }], { id: 'other' });
  const history = byId([old, recent, otherExercise]);

  it('returns the most recent session containing the exercise', () => {
    const last = lastPerformance(history, BENCH);
    expect(last?.workoutId).toBe('recent');
    expect(last?.sets.map((s) => [s.reps, s.weight])).toEqual([
      [8, 62.5],
      [7, 62.5],
    ]);
  });

  it('returns null for an exercise never done', () => {
    expect(lastPerformance(history, 'bi-squat')).toBeNull();
  });

  it('respects the before and exclude options (editing a past workout)', () => {
    expect(lastPerformance(history, BENCH, { before: T0 - 10 * DAY })?.workoutId).toBe('old');
    expect(lastPerformance(history, BENCH, { excludeWorkoutId: 'recent' })?.workoutId).toBe('old');
  });

  it('skips sessions where the exercise has no completed sets', () => {
    const skipped = workout(T0 - DAY, [{ exerciseId: BENCH, sets: [set(5, 100, false)] }]);
    expect(lastPerformance(byId([old, recent, skipped]), BENCH)?.workoutId).toBe('recent');
  });

  it('merges sets when the exercise appears twice in a session', () => {
    const w = workout(T0, [
      { exerciseId: BENCH, sets: [set(5, 80)] },
      { exerciseId: ROW, sets: [set(5, 50)] },
      { exerciseId: BENCH, sets: [set(10, 50)] },
    ]);
    expect(lastPerformance(byId([w]), BENCH)?.sets.map((s) => s.reps)).toEqual([5, 10]);
  });

  it('ignores unfinished workouts', () => {
    const inProgress = { ...workout(T0, [{ exerciseId: BENCH, sets: [set(1, 1)] }]), endedAt: null };
    expect(lastPerformance(byId([inProgress]), BENCH)).toBeNull();
  });
});

describe('exercise history (FR-22) and sorting (FR-21)', () => {
  it('lists every performance newest first', () => {
    const a = workout(T0 - 2 * DAY, [{ exerciseId: BENCH, sets: [set(5, 1)] }], { id: 'a' });
    const b = workout(T0, [{ exerciseId: BENCH, sets: [set(5, 2)] }], { id: 'b' });
    const c = workout(T0 - DAY, [{ exerciseId: ROW, sets: [set(5, 3)] }], { id: 'c' });
    const h = byId([a, b, c]);
    expect(exerciseHistory(h, BENCH).map((p) => p.workoutId)).toEqual(['b', 'a']);
    expect(sortedHistory(h).map((w) => w.id)).toEqual(['b', 'c', 'a']);
    expect(recentlyUsedExerciseIds(h)).toEqual([BENCH, ROW]);
  });
});

describe('personal bests (FR-20)', () => {
  const h = byId([
    workout(T0 - 7 * DAY, [{ exerciseId: BENCH, sets: [set(5, 80), set(8, 70)] }]),
    workout(T0 - 3 * DAY, [{ exerciseId: BENCH, sets: [set(3, 85)] }]),
  ]);
  const pb = personalBests(h, BENCH);

  it('computes heaviest weight, best e1RM and most reps at a weight', () => {
    expect(pb.heaviestWeight).toBe(85);
    // max(80*(1+5/30)=93.33, 70*(1+8/30)=88.67, 85*1.1=93.5)
    expect(pb.bestE1rm).toBeCloseTo(93.5, 5);
    expect(pb.mostRepsAtWeight['70.00']).toBe(8);
    expect(pb.mostReps).toBe(8);
  });

  it('detects beaten records', () => {
    expect(recordsBeaten(set(1, 90), pb)).toEqual(['weight']);
    expect(recordsBeaten(set(12, 70), pb)).toEqual(['e1rm', 'reps']);
    expect(recordsBeaten(set(5, 60), pb)).toEqual([]);
    expect(recordsBeaten(set(1, 90, false), pb)).toEqual([]);
  });

  it('does not report records on the first ever performance', () => {
    expect(recordsBeaten(set(5, 100), personalBests({}, BENCH))).toEqual([]);
  });
});

describe('summariseSets', () => {
  it('groups equal consecutive sets', () => {
    const s = summariseSets([set(8, 60), set(8, 60), set(6, 65), set(12, 0)], (kg) => `${kg} kg`);
    expect(s).toBe('2×8 @ 60 kg, 1×6 @ 65 kg, 1×12');
  });
});
