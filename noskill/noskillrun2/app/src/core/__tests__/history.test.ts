import { describe, expect, it } from 'vitest';
import { exerciseHistory, lastPerformance, liveSessions, newBests, personalBests } from '../history';
import { estimate1RM } from '../oneRm';
import { session, set } from './fixtures';

describe('estimated 1RM (Epley)', () => {
  it('computes known values', () => {
    expect(estimate1RM(100, 1)).toBe(100);
    expect(estimate1RM(100, 10)).toBeCloseTo(133.33, 2);
    expect(estimate1RM(80, 5)).toBeCloseTo(93.33, 2);
  });
  it('rejects invalid or unreliable inputs', () => {
    expect(estimate1RM(0, 5)).toBeNull();
    expect(estimate1RM(100, 0)).toBeNull();
    expect(estimate1RM(100, 16)).toBeNull();
  });
});

describe('history and previous results', () => {
  const s1 = session(0, { bench: [set(8, 80), set(8, 80)] });
  const s2 = session(3, { squat: [set(5, 100)] });
  const s3 = session(7, { bench: [set(6, 85), set(5, 85, false)] });
  const deleted = session(10, { bench: [set(1, 200)] }, 60, { deleted: true });
  const all = [s1, s2, s3, deleted];

  it('lists live sessions newest first', () => {
    expect(liveSessions(all).map((s) => s.id)).toEqual([s3.id, s2.id, s1.id]);
  });

  it('returns the last completed performance of an exercise', () => {
    const p = lastPerformance('bench', all)!;
    expect(p.sessionId).toBe(s3.id);
    expect(p.sets.map((s) => [s.reps, s.weightKg])).toEqual([[6, 85]]);
    expect(lastPerformance('bench', all, { excludeSessionId: s3.id })!.sessionId).toBe(s1.id);
    expect(lastPerformance('bench', all, { before: s3.startedAt })!.sessionId).toBe(s1.id);
    expect(lastPerformance('deadlift', all)).toBeNull();
  });

  it('combines sets when the exercise appears twice in a workout', () => {
    const s = session(0, { bench: [set(5, 60)] });
    s.exercises.push({ id: 'dup', exerciseId: 'bench', sets: [set(3, 70)] });
    expect(lastPerformance('bench', [s])!.sets.map((x) => x.weightKg)).toEqual([60, 70]);
  });

  it('builds a single-exercise history with summaries', () => {
    const h = exerciseHistory('bench', all);
    expect(h).toHaveLength(2);
    expect(h[0]).toMatchObject({ sessionId: s3.id, topSetKg: 85, totalReps: 6, volumeKg: 510 });
    expect(h[1]).toMatchObject({ sessionId: s1.id, topSetKg: 80, totalReps: 16, volumeKg: 1280 });
    expect(h[1].bestE1RMKg).toBeCloseTo(80 * (1 + 8 / 30));
  });

  it('detects new personal bests', () => {
    const bests = personalBests('bench', all, { excludeSessionId: 'current' })!;
    expect(bests.maxWeightKg).toBe(85);
    expect(newBests(set(1, 90), bests)).toContain('weight');
    expect(newBests(set(9, 80), bests)).toEqual(['reps', 'e1rm']);
    expect(newBests(set(5, 80), bests)).toEqual([]);
    expect(newBests(set(9, 80, false), bests)).toEqual([]);
    expect(newBests(set(5, 80), null)).toEqual([]);
  });
});
