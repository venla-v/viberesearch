import { exerciseHistory, lastPerformance, personalBests, prefillSets, recordsBeaten } from '../history';
import { DAY, set, T0, workout } from './fixtures';

const w1 = workout('w1', T0, [{ exerciseId: 'bench', sets: [set(60, 10), set(60, 8), set(70, 1, false)] }]);
const w2 = workout('w2', T0 + 3 * DAY, [
  { exerciseId: 'squat', sets: [set(100, 5)] },
  { exerciseId: 'bench', sets: [set(62.5, 8), set(62.5, 7)] },
]);
const deleted = workout('w3', T0 + 5 * DAY, [{ exerciseId: 'bench', sets: [set(200, 1)] }], { deletedAt: T0 + 6 * DAY });
const active = workout('w4', T0 + 6 * DAY, [{ exerciseId: 'bench', sets: [set(300, 1)] }], { endedAt: null });
const all = [w1, w2, deleted, active];

describe('previous results', () => {
  it('returns the most recent finished workout with the exercise', () => {
    const last = lastPerformance(all, 'bench');
    expect(last?.workoutId).toBe('w2');
    expect(last?.sets.map((s) => [s.weightKg, s.reps])).toEqual([
      [62.5, 8],
      [62.5, 7],
    ]);
  });

  it('ignores deleted and unfinished workouts and uncompleted sets', () => {
    const hist = exerciseHistory(all, 'bench');
    expect(hist.map((h) => h.workoutId)).toEqual(['w2', 'w1']);
    expect(hist[1].sets).toHaveLength(2);
  });

  it('can exclude the workout being edited', () => {
    expect(lastPerformance(all, 'bench', 'w2')?.workoutId).toBe('w1');
  });

  it('returns null for an exercise never done', () => {
    expect(lastPerformance(all, 'deadlift')).toBeNull();
  });

  it('merges sets when an exercise appears twice in one workout', () => {
    const w = workout('x', T0, [
      { exerciseId: 'bench', sets: [set(50, 5)] },
      { exerciseId: 'bench', sets: [set(55, 5)] },
    ]);
    expect(lastPerformance([w], 'bench')?.sets.map((s) => s.weightKg)).toEqual([50, 55]);
  });
});

describe('pre-filling sets', () => {
  it('copies the previous sets exactly, not completed', () => {
    const sets = prefillSets(lastPerformance(all, 'bench'));
    expect(sets.map((s) => [s.weightKg, s.reps, s.completed])).toEqual([
      [62.5, 8, false],
      [62.5, 7, false],
    ]);
  });

  it('extends with the last previous set when more sets are planned', () => {
    const sets = prefillSets(lastPerformance(all, 'bench'), { plannedSets: 3 });
    expect(sets.map((s) => s.reps)).toEqual([8, 7, 7]);
  });

  it('uses template targets when there is no history', () => {
    const sets = prefillSets(null, { plannedSets: 2, targetReps: 12, targetWeightKg: 20 });
    expect(sets.map((s) => [s.weightKg, s.reps])).toEqual([
      [20, 12],
      [20, 12],
    ]);
  });

  it('creates new set ids', () => {
    const prev = lastPerformance(all, 'bench')!;
    const sets = prefillSets(prev);
    expect(sets[0].id).not.toBe(prev.sets[0].id);
  });
});

describe('personal bests', () => {
  it('computes heaviest weight, most reps and best e1RM', () => {
    const b = personalBests(all, 'bench')!;
    expect(b.heaviestWeightKg).toBe(62.5);
    expect(b.mostReps).toBe(10);
    expect(b.bestE1rmKg).toBeCloseTo(60 * (1 + 10 / 30)); // 60×10 beats 62.5×8
  });

  it('flags only records actually beaten', () => {
    const b = personalBests(all, 'bench')!;
    expect(recordsBeaten(set(65, 3), b)).toEqual(['weight']);
    expect(recordsBeaten(set(40, 12), b)).toEqual(['reps']);
    expect(recordsBeaten(set(65, 10), b)).toEqual(['weight', 'e1rm']);
    expect(recordsBeaten(set(65, 10, false), b)).toEqual([]);
    expect(recordsBeaten(set(65, 10), null)).toEqual([]);
  });
});
