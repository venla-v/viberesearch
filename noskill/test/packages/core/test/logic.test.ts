import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_EXERCISES,
  MUSCLE_GROUPS,
  beatsPersonalBest,
  bodyweightSeries,
  bodyweightsToCsv,
  buckets,
  csvField,
  displayWeight,
  durationSeries,
  estimateOneRepMax,
  exerciseProgress,
  exerciseSessions,
  filterExercises,
  hasEnoughData,
  linearTrendPredictor,
  parseNumberInput,
  personalBests,
  predictExercise,
  rangeStart,
  unitToKg,
  volumeSeries,
  workoutCounts,
  workoutsToCsv,
  type WorkoutDetail,
} from '../src';

const DAY = 86400000;
const NOW = Date.UTC(2026, 5, 15, 12); // Monday 15 June 2026

function workout(id: string, startedAt: number, sets: Array<[string, number, number, boolean?]>, minutes = 60): WorkoutDetail {
  const byEx = new Map<string, WorkoutDetail['exercises'][number]>();
  sets.forEach(([exId, reps, kg, completed = true], i) => {
    const ex = BUILT_IN_EXERCISES.find((e) => e.id === exId)!;
    let we = byEx.get(exId);
    if (!we) {
      we = { id: `${id}-${exId}`, workoutId: id, exerciseId: exId, position: byEx.size, notes: null, exercise: ex, sets: [] };
      byEx.set(exId, we);
    }
    we.sets.push({ id: `${id}-${i}`, workoutExerciseId: we.id, position: we.sets.length, reps, weightKg: kg, completed });
  });
  return {
    id,
    templateId: null,
    name: 'W',
    startedAt,
    endedAt: startedAt + minutes * 60000,
    notes: null,
    status: 'finished',
    exercises: [...byEx.values()],
  };
}

describe('exercise library (FR-1)', () => {
  it('has 2–5 exercises for every muscle group and unique ids', () => {
    for (const g of MUSCLE_GROUPS) {
      const n = BUILT_IN_EXERCISES.filter((e) => e.muscleGroup === g).length;
      expect(n, g).toBeGreaterThanOrEqual(2);
      expect(n, g).toBeLessThanOrEqual(5);
    }
    expect(new Set(BUILT_IN_EXERCISES.map((e) => e.id)).size).toBe(BUILT_IN_EXERCISES.length);
  });
  it('searches by name and filters by muscle group', () => {
    expect(filterExercises(BUILT_IN_EXERCISES, 'PRESS', null).map((e) => e.name)).toContain('Bench Press');
    const chest = filterExercises(BUILT_IN_EXERCISES, 'press', 'chest');
    expect(chest.every((e) => e.muscleGroup === 'chest')).toBe(true);
    expect(chest.map((e) => e.name)).toEqual(['Bench Press', 'Incline Dumbbell Press']);
  });
});

describe('units (FR-33)', () => {
  it('converts and round-trips kg/lb', () => {
    expect(displayWeight(100, 'kg')).toBe(100);
    expect(displayWeight(100, 'lb')).toBe(220.46);
    expect(displayWeight(unitToKg(225, 'lb'), 'lb')).toBe(225);
  });
  it('parses decimal input with comma or dot', () => {
    expect(parseNumberInput('82,5')).toBe(82.5);
    expect(parseNumberInput('82.5')).toBe(82.5);
    expect(parseNumberInput('')).toBeNull();
    expect(parseNumberInput('-3')).toBeNull();
    expect(parseNumberInput('abc')).toBeNull();
  });
});

describe('estimated 1RM', () => {
  it('uses Epley and limits to 1–12 reps', () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
    expect(estimateOneRepMax(100, 10)).toBeCloseTo(133.33, 2);
    expect(estimateOneRepMax(100, 13)).toBeNull();
    expect(estimateOneRepMax(0, 5)).toBeNull();
    expect(estimateOneRepMax(100, 0)).toBeNull();
  });
});

describe('statistics (FR-23..FR-27, FR-30)', () => {
  const ws = [
    workout('a', NOW - 40 * DAY, [['bi-squat', 5, 100], ['bi-squat', 5, 100]], 50),
    workout('b', NOW - 5 * DAY, [['bi-squat', 5, 105], ['bi-bench-press', 8, 70], ['bi-bench-press', 8, 70, false]], 70),
    workout('c', NOW - 1 * DAY, [['bi-squat', 3, 110]], 40),
  ];

  it('range start and buckets', () => {
    expect(rangeStart('all', NOW)).toBeNull();
    expect(rangeStart('week', NOW)).toBe(Date.UTC(2026, 5, 9));
    expect(buckets('week', NOW, null)).toHaveLength(7);
    expect(buckets('year', NOW, null).every((b) => b.size === 'month')).toBe(true);
  });

  it('counts workouts in the selected period', () => {
    expect(workoutCounts(ws, 'week', NOW).total).toBe(2);
    expect(workoutCounts(ws, 'month', NOW).total).toBe(2);
    expect(workoutCounts(ws, '6months', NOW).total).toBe(3);
    expect(workoutCounts(ws, 'all', NOW).total).toBe(3);
    const s = workoutCounts(ws, 'week', NOW).series;
    expect(s.reduce((a, b) => a + b.value, 0)).toBe(2);
  });

  it('ignores active workouts', () => {
    const active = { ...workout('x', NOW - DAY, [['bi-squat', 5, 100]]), status: 'active' as const, endedAt: null };
    expect(workoutCounts([...ws, active], 'week', NOW).total).toBe(2);
  });

  it('durations over time', () => {
    const d = durationSeries(ws, 'all', NOW);
    expect(d.series.map((p) => p.value)).toEqual([50, 70, 40]);
    expect(d.averageMinutes).toBe(53);
  });

  it('total completed sets and reps, overall and per exercise', () => {
    const all = volumeSeries(ws, 'all', NOW);
    expect(all.totalSets).toBe(5);
    expect(all.totalReps).toBe(5 + 5 + 5 + 8 + 3);
    const bench = volumeSeries(ws, 'all', NOW, 'bi-bench-press');
    expect(bench.totalSets).toBe(1);
    expect(bench.totalReps).toBe(8);
  });

  it('top-set weight and e1RM per session', () => {
    const p = exerciseProgress(ws, 'bi-squat', 'all', NOW);
    expect(p.topSet.map((x) => x.value)).toEqual([100, 105, 110]);
    expect(p.e1rm[0]!.value).toBeCloseTo(100 * (1 + 5 / 30));
    expect(exerciseProgress(ws, 'bi-squat', 'week', NOW).topSet).toHaveLength(2);
  });

  it('bodyweight series in range', () => {
    const s = bodyweightSeries(
      [
        { id: '1', date: '2026-06-14', weightKg: 80 },
        { id: '2', date: '2025-01-01', weightKg: 85 },
      ],
      'month',
      NOW,
    );
    expect(s).toEqual([{ t: Date.UTC(2026, 5, 14), value: 80 }]);
  });

  it('personal bests (FR-20)', () => {
    const prev = personalBests([
      { weightKg: 100, reps: 5 },
      { weightKg: 90, reps: 8 },
    ]);
    expect(prev.maxWeightKg).toBe(100);
    expect(beatsPersonalBest({ weightKg: 102.5, reps: 5 }, prev)).toEqual(['weight', 'e1rm']);
    expect(beatsPersonalBest({ weightKg: 80, reps: 10 }, prev)).toEqual(['reps']);
    expect(beatsPersonalBest({ weightKg: 50, reps: 5 }, prev)).toEqual([]);
    expect(beatsPersonalBest({ weightKg: 50, reps: 5 }, null)).toEqual([]);
  });
});

describe('prediction (FR-28, FR-29, TR-6, TR-7)', () => {
  const series = (n: number, everyDays: number, start: number, step: number) =>
    Array.from({ length: n }, (_, i) => ({ t: NOW - (n - 1 - i) * everyDays * DAY, value: start + i * step }));

  it('needs enough sessions over enough weeks', () => {
    expect(hasEnoughData(series(3, 10, 100, 2), NOW)).toEqual({ sessions: 3, spanDays: 20 });
    expect(hasEnoughData(series(8, 1, 100, 2), NOW)).not.toBe(true); // 8 sessions in one week
    expect(hasEnoughData(series(4, 7, 100, 2), NOW)).toBe(true);
    expect(linearTrendPredictor.predict(series(3, 7, 100, 2), { now: NOW, horizonDays: 56 })).toBeNull();
  });

  it('fits a linear trend and projects it forward', () => {
    const r = linearTrendPredictor.predict(series(6, 7, 100, 2.5), { now: NOW, horizonDays: 56 })!;
    expect(r.changePerWeekKg).toBeCloseTo(2.5);
    expect(r.projected[0]!.value).toBeCloseTo(112.5);
    expect(r.projected[r.projected.length - 1]!.value).toBeCloseTo(112.5 + 8 * 2.5);
    expect(r.projected).toHaveLength(9);
    expect(r.lower[0]!.value).toBeCloseTo(r.projected[0]!.value); // perfect fit → no band
  });

  it('ignores history older than the window and never predicts below zero', () => {
    const old = [{ t: NOW - 400 * DAY, value: 500 }, ...series(5, 7, 100, 0)];
    const r = linearTrendPredictor.predict(old, { now: NOW, horizonDays: 56 })!;
    expect(r.sessions).toBe(5);
    expect(r.changePerWeekKg).toBeCloseTo(0);
    const down = linearTrendPredictor.predict(series(5, 7, 10, -5), { now: NOW, horizonDays: 56 })!;
    expect(Math.min(...down.projected.map((p) => p.value))).toBe(0);
  });

  it('predicts both e1RM and top set for an exercise', () => {
    const ws = Array.from({ length: 5 }, (_, i) => workout(`w${i}`, NOW - (4 - i) * 7 * DAY, [['bi-squat', 5, 100 + i * 2.5]]));
    const p = predictExercise(exerciseSessions(ws, 'bi-squat'), NOW);
    expect(p.insufficient).toBeNull();
    expect(p.topSet!.changePerWeekKg).toBeCloseTo(2.5);
    expect(p.e1rm!.changePerWeekKg).toBeCloseTo(2.5 * (1 + 5 / 30));
    const few = predictExercise(exerciseSessions(ws.slice(0, 2), 'bi-squat'), NOW);
    expect(few.topSet).toBeNull();
    expect(few.insufficient?.sessions).toBe(2);
  });
});

describe('CSV export (FR-34)', () => {
  it('escapes fields and guards against formula injection', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvField(-5)).toBe('-5');
  });
  it('exports one row per set in the chosen unit', () => {
    const csv = workoutsToCsv([workout('a', NOW, [['bi-squat', 5, 100], ['bi-squat', 5, 100]])], 'lb');
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('Squat');
    expect(lines[1]).toContain('220.46,lb');
    expect(bodyweightsToCsv([{ id: '1', date: '2026-01-01', weightKg: 80 }], 'kg')).toBe('date,weight,unit\r\n2026-01-01,80,kg\r\n');
  });
});
