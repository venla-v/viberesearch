import { describe, expect, it } from 'vitest';
import {
  exerciseHistory,
  finishedSessions,
  getPreviousPerformance,
  groupSets,
  personalBests,
  recordsBeaten,
  summarizeSets,
} from '../history';
import { DAY, NOW, session, set } from './fixtures';

const sessions = [
  session('a', NOW - 20 * DAY, [{ exerciseId: 'bench', sets: [set(5, 80), set(5, 80)] }]),
  session('b', NOW - 10 * DAY, [
    { exerciseId: 'bench', sets: [set(8, 60)] },
    { exerciseId: 'squat', sets: [set(5, 100)] },
  ]),
  session('c', NOW - 5 * DAY, [{ exerciseId: 'squat', sets: [set(5, 105), set(3, 0, false)] }]),
  session('deleted', NOW - 2 * DAY, [{ exerciseId: 'bench', sets: [set(1, 200)] }], { deleted: true }),
  session('active', NOW - 1000, [{ exerciseId: 'bench', sets: [set(1, 150)] }], { endedAt: undefined }),
];

describe('history', () => {
  it('lists finished, non-deleted sessions newest first (FR-17, FR-21)', () => {
    expect(finishedSessions(sessions).map((s) => s.id)).toEqual(['c', 'b', 'a']);
  });

  it('finds the previous performance of an exercise (FR-18)', () => {
    const prev = getPreviousPerformance(sessions, 'bench');
    expect(prev?.sessionId).toBe('b');
    expect(prev?.sets.map((s) => [s.reps, s.weightKg])).toEqual([[8, 60]]);
    expect(getPreviousPerformance(sessions, 'bench', 'b')?.sessionId).toBe('a');
    expect(getPreviousPerformance(sessions, 'deadlift')).toBeNull();
  });

  it('ignores sessions where the exercise had no completed sets', () => {
    const s = [
      ...sessions,
      session('d', NOW - DAY, [{ exerciseId: 'squat', sets: [set(5, 110, false)] }]),
    ];
    expect(getPreviousPerformance(s, 'squat')?.sessionId).toBe('c');
  });

  it('summarises sets: top set, best e1RM, reps and volume', () => {
    const sum = summarizeSets([set(5, 100), set(8, 90), set(3, 100)]);
    expect(sum.topSetWeightKg).toBe(100);
    expect(sum.topSetReps).toBe(5);
    expect(sum.bestE1rmKg).toBeCloseTo(100 * (1 + 5 / 30), 6);
    expect(sum.totalReps).toBe(16);
    expect(sum.volumeKg).toBe(500 + 720 + 300);
  });

  it('builds full exercise history (FR-22)', () => {
    const h = exerciseHistory(sessions, 'squat');
    expect(h.map((x) => x.sessionId)).toEqual(['c', 'b']);
    expect(h[0].sets).toHaveLength(1); // incomplete set excluded
  });

  it('detects beaten personal bests (FR-20)', () => {
    const pb = personalBests(sessions, 'bench');
    expect(pb).toEqual({ heaviestKg: 80, mostReps: 8, bestE1rmKg: expect.closeTo(93.333, 2) });
    expect(recordsBeaten(set(5, 82.5), pb)).toEqual(['weight', 'e1rm']);
    expect(recordsBeaten(set(10, 50), pb)).toEqual(['reps']);
    expect(recordsBeaten(set(5, 70), pb)).toEqual([]);
    expect(recordsBeaten(set(5, 90, false), pb)).toEqual([]);
    expect(recordsBeaten(set(5, 90), null)).toEqual([]);
  });

  it('groups identical consecutive sets for compact display', () => {
    expect(groupSets([set(8, 60), set(8, 60), set(6, 60)])).toEqual([
      { count: 2, reps: 8, weightKg: 60 },
      { count: 1, reps: 6, weightKg: 60 },
    ]);
  });
});
