import { estimateOneRepMax } from '../oneRepMax';
import {
  bodyweightSeries,
  dateKeyToTime,
  durationSeries,
  exerciseProgress,
  exercisesWithHistory,
  isValidDateKey,
  rangeStart,
  startOfWeek,
  toDateKey,
  volumeSeries,
  workoutCounts,
} from '../stats';
import { formatWeight, kgToUnit, parseNumber, unitToKg } from '../units';
import { DAY, set, T0, workout } from './fixtures';

const NOW = T0 + 20 * DAY; // Sunday 2026-06-21 10:00 UTC

const ws = [
  workout('a', T0, [{ exerciseId: 'bench', sets: [set(60, 10), set(60, 8)] }]),
  workout('b', T0 + 7 * DAY, [{ exerciseId: 'bench', sets: [set(65, 5), set(62.5, 8)] }], {
    endedAt: T0 + 7 * DAY + 90 * 60000,
  }),
  workout('c', T0 + 14 * DAY, [
    { exerciseId: 'bench', sets: [set(70, 3), set(70, 5), set(0, 0, false)] },
    { exerciseId: 'squat', sets: [set(100, 5)] },
  ]),
  workout('d', NOW - 1 * DAY, [{ exerciseId: 'squat', sets: [set(105, 5), set(105, 5)] }]),
  workout('old', T0 - 400 * DAY, [{ exerciseId: 'squat', sets: [set(80, 5)] }]),
  workout('gone', T0 + 2 * DAY, [{ exerciseId: 'bench', sets: [set(999, 1)] }], { deletedAt: 1 }),
];

describe('estimated 1RM', () => {
  it('uses the Epley formula', () => {
    expect(estimateOneRepMax(100, 5)).toBeCloseTo(116.667, 2);
    expect(estimateOneRepMax(100, 10)).toBeCloseTo(133.333, 2);
  });
  it('returns the weight for a single rep and 0 for empty sets', () => {
    expect(estimateOneRepMax(140, 1)).toBe(140);
    expect(estimateOneRepMax(0, 5)).toBe(0);
    expect(estimateOneRepMax(100, 0)).toBe(0);
  });
  it('caps very high rep counts', () => {
    expect(estimateOneRepMax(50, 30)).toBe(estimateOneRepMax(50, 12));
  });
});

describe('units', () => {
  it('converts kg and lb both ways', () => {
    expect(kgToUnit(100, 'lb')).toBeCloseTo(220.462, 2);
    expect(unitToKg(kgToUnit(82.5, 'lb'), 'lb')).toBeCloseTo(82.5, 10);
    expect(kgToUnit(5, 'kg')).toBe(5);
  });
  it('formats and parses', () => {
    expect(formatWeight(100, 'kg')).toBe('100 kg');
    expect(formatWeight(100, 'lb')).toBe('220.5 lb');
    expect(parseNumber('82,5')).toBe(82.5);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('-1')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
  });
});

describe('time ranges', () => {
  it('computes range starts', () => {
    expect(toDateKey(rangeStart('week', NOW))).toBe('2026-06-15');
    expect(toDateKey(rangeStart('month', NOW))).toBe('2026-05-23');
    expect(toDateKey(rangeStart('6months', NOW))).toBe('2025-12-21');
    expect(toDateKey(rangeStart('year', NOW))).toBe('2025-06-21');
    expect(toDateKey(rangeStart('all', NOW, T0 - 400 * DAY))).toBe('2025-04-27');
  });
  it('weeks start on Monday', () => {
    expect(toDateKey(startOfWeek(NOW))).toBe('2026-06-15');
  });
});

describe('workout counts (FR-23)', () => {
  it('counts per day over a week', () => {
    const r = workoutCounts(ws, 'week', NOW);
    expect(r.granularity).toBe('day');
    expect(r.buckets).toHaveLength(7);
    expect(r.total).toBe(2);
    expect(r.buckets[0].value).toBe(1); // Monday 15th
    expect(r.buckets[5].value).toBe(1); // Saturday 20th
  });
  it('counts per week over a month, excluding deleted workouts', () => {
    const r = workoutCounts(ws, 'month', NOW);
    expect(r.granularity).toBe('week');
    expect(r.total).toBe(4);
    expect(r.buckets.reduce((n, b) => n + b.value, 0)).toBe(4);
  });
  it('counts per month over all time', () => {
    const r = workoutCounts(ws, 'all', NOW);
    expect(r.granularity).toBe('month');
    expect(r.total).toBe(5);
    expect(r.buckets[0].value).toBe(1);
  });
  it('handles no data', () => {
    const r = workoutCounts([], 'all', NOW);
    expect(r.total).toBe(0);
    expect(r.buckets.length).toBeGreaterThan(0);
  });
});

describe('durations (FR-24)', () => {
  it('lists minutes per workout, oldest first', () => {
    expect(durationSeries(ws, 'month', NOW).map((p) => p.value)).toEqual([60, 90, 60, 60]);
  });
});

describe('sets and reps (FR-25)', () => {
  it('totals completed sets and reps overall', () => {
    const v = volumeSeries(ws, 'month', NOW);
    expect(v.totalSets).toBe(9);
    expect(v.totalReps).toBe(10 + 8 + 5 + 8 + 3 + 5 + 5 + 5 + 5);
  });
  it('totals per exercise', () => {
    const v = volumeSeries(ws, 'month', NOW, 'squat');
    expect(v.totalSets).toBe(3);
    expect(v.totalReps).toBe(15);
    expect(v.sets.reduce((n, b) => n + b.value, 0)).toBe(3);
  });
});

describe('exercise progress (FR-27)', () => {
  it('gives top set and best e1RM per session', () => {
    const p = exerciseProgress(ws, 'bench', 'all', NOW);
    expect(p.map((x) => x.workoutId)).toEqual(['a', 'b', 'c']);
    expect(p.map((x) => x.topSetKg)).toEqual([60, 65, 70]);
    expect(p[2].topSetReps).toBe(5);
    expect(p[1].e1rmKg).toBeCloseTo(Math.max(estimateOneRepMax(65, 5), estimateOneRepMax(62.5, 8)));
  });
  it('respects the time range', () => {
    expect(exerciseProgress(ws, 'squat', 'month', NOW)).toHaveLength(2);
    expect(exerciseProgress(ws, 'squat', 'all', NOW)).toHaveLength(3);
  });
  it('lists exercises with history, most frequent first', () => {
    expect(exercisesWithHistory(ws)).toEqual(['squat', 'bench']);
  });
});

describe('bodyweight (FR-26)', () => {
  const entries = [
    { id: '1', updatedAt: 0, date: '2026-06-20', weightKg: 80 },
    { id: '2', updatedAt: 0, date: '2026-06-01', weightKg: 81 },
    { id: '3', updatedAt: 0, date: '2026-01-01', weightKg: 85 },
    { id: '4', updatedAt: 0, date: '2026-06-10', weightKg: 1, deletedAt: 5 },
  ];
  it('sorts by date and filters by range and deletion', () => {
    expect(bodyweightSeries(entries, 'month', NOW).map((p) => p.value)).toEqual([81, 80]);
    expect(bodyweightSeries(entries, 'all', NOW).map((p) => p.value)).toEqual([85, 81, 80]);
  });
  it('validates date keys', () => {
    expect(isValidDateKey('2026-02-29')).toBe(false);
    expect(isValidDateKey('2028-02-29')).toBe(true);
    expect(isValidDateKey('2026-6-1')).toBe(false);
    expect(toDateKey(dateKeyToTime('2026-06-20'))).toBe('2026-06-20');
  });
});

describe('performance (NFR-10)', () => {
  it('handles five years of history quickly', () => {
    const big = [];
    for (let i = 0; i < 5 * 52 * 4; i++) {
      big.push(
        workout(`p${i}`, NOW - i * 1.75 * DAY, [
          { exerciseId: 'bench', sets: [set(60, 8), set(60, 8), set(60, 8)] },
          { exerciseId: 'squat', sets: [set(100, 5), set(100, 5), set(100, 5)] },
          { exerciseId: 'row', sets: [set(50, 10), set(50, 10), set(50, 10)] },
        ]),
      );
    }
    const t = Date.now();
    workoutCounts(big, 'all', NOW);
    volumeSeries(big, 'all', NOW);
    exerciseProgress(big, 'bench', 'all', NOW);
    durationSeries(big, 'all', NOW);
    expect(Date.now() - t).toBeLessThan(500);
  });
});
