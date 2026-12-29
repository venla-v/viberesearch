import { estimate1RM } from '../oneRM';
import {
  bodyweightSeries,
  bucketize,
  durationSeries,
  exerciseProgress,
  inRange,
  parseLocalDate,
  performedExerciseIds,
  rangeStart,
  startOfPeriod,
  toLocalDateString,
  totals,
} from '../stats';
import { formatDuration, formatWeight, kgToUnit, parseRepsInput, parseWeightInput, unitToKg } from '../units';
import { DAY, set, T0, workout } from './helpers';

describe('estimated 1RM', () => {
  it('uses the Epley formula', () => {
    expect(estimate1RM(100, 1)).toBe(100);
    expect(estimate1RM(100, 5)).toBeCloseTo(116.667, 2);
    expect(estimate1RM(60, 10)).toBeCloseTo(80);
  });
  it('returns null for missing or unreliable input', () => {
    expect(estimate1RM(null, 5)).toBeNull();
    expect(estimate1RM(100, 0)).toBeNull();
    expect(estimate1RM(0, 5)).toBeNull();
    expect(estimate1RM(100, 16)).toBeNull();
    expect(estimate1RM(100, null)).toBeNull();
  });
});

describe('units (FR-33)', () => {
  it('converts kg and lb', () => {
    expect(kgToUnit(100, 'lb')).toBeCloseTo(220.462, 2);
    expect(unitToKg(225, 'lb')).toBeCloseTo(102.058, 2);
    expect(formatWeight(100, 'kg')).toBe('100 kg');
    expect(formatWeight(100, 'lb')).toBe('220.5 lb');
    expect(formatWeight(null, 'kg')).toBe('–');
  });
  it('parses user input', () => {
    expect(parseWeightInput('62,5', 'kg')).toBe(62.5);
    expect(parseWeightInput('', 'kg')).toBeNull();
    expect(parseWeightInput('abc', 'kg')).toBeNaN();
    expect(parseWeightInput('-1', 'kg')).toBeNaN();
    expect(parseRepsInput('8')).toBe(8);
    expect(parseRepsInput('8.5')).toBeNaN();
    expect(parseRepsInput(' ')).toBeNull();
  });
  it('formats durations', () => {
    expect(formatDuration(3725)).toBe('1h 02m');
    expect(formatDuration(65)).toBe('1m 05s');
    expect(formatDuration(null)).toBe('–');
  });
});

describe('time ranges and periods (FR-30)', () => {
  const now = new Date(2026, 5, 15, 12).getTime(); // Mon 15 Jun 2026
  it('computes range starts', () => {
    expect(rangeStart('all', now)).toBeNull();
    expect(new Date(rangeStart('week', now)!).getDate()).toBe(9);
    expect(toLocalDateString(rangeStart('month', now)!)).toBe('2026-05-16');
    expect(toLocalDateString(rangeStart('6months', now)!)).toBe('2025-12-16');
    expect(toLocalDateString(rangeStart('year', now)!)).toBe('2025-06-16');
    expect(inRange(now - 3 * DAY, 'week', now)).toBe(true);
    expect(inRange(now - 8 * DAY, 'week', now)).toBe(false);
    expect(inRange(now + DAY, 'all', now)).toBe(false);
  });
  it('computes Monday-based weeks, months and years', () => {
    const sun = new Date(2026, 5, 14, 20).getTime();
    expect(toLocalDateString(startOfPeriod(sun, 'week'))).toBe('2026-06-08');
    expect(toLocalDateString(startOfPeriod(sun, 'month'))).toBe('2026-06-01');
    expect(toLocalDateString(startOfPeriod(sun, 'year'))).toBe('2026-01-01');
  });
  it('round-trips local dates', () => {
    expect(toLocalDateString(parseLocalDate('2026-03-09'))).toBe('2026-03-09');
  });
});

describe('statistics (FR-23 … FR-27)', () => {
  // T0 = Mon 5 Jan 2026
  const w1 = workout(T0, [
    ['bench', [set(5, 100), set(5, 100), set(null, null, false)]],
    ['row', [set(10, 60)]],
  ], { durationSec: 3000 });
  const w2 = workout(T0 + 2 * DAY, [['bench', [set(3, 105), set(8, 90)]]], { durationSec: 2400 });
  const w3 = workout(T0 + 14 * DAY, [['row', [set(12, 60)]]], { durationSec: 1800 });
  const draft = workout(T0 + 15 * DAY, [['row', [set(1, 1)]]], { endedAt: null });
  const all = [w3, w1, draft, w2];
  const now = T0 + 20 * DAY;

  it('counts workouts per week including empty weeks', () => {
    const b = bucketize(all, 'week', 'month', now);
    const nonEmpty = b.filter((x) => x.count > 0);
    expect(nonEmpty.map((x) => [toLocalDateString(x.start), x.count])).toEqual([
      ['2026-01-05', 2],
      ['2026-01-19', 1],
    ]);
    expect(b.some((x) => toLocalDateString(x.start) === '2026-01-12' && x.count === 0)).toBe(true);
  });

  it('counts sets and reps overall and per exercise', () => {
    const t = totals(all, 'all', now);
    expect(t.workouts).toBe(3);
    expect(t.sets).toBe(2 + 1 + 2 + 1);
    expect(t.reps).toBe(10 + 10 + 11 + 12);
    expect(t.avgDurationSec).toBe((3000 + 2400 + 1800) / 3);
    const bench = totals(all, 'all', now, 'bench');
    expect(bench).toMatchObject({ workouts: 2, sets: 4, reps: 21 });
  });

  it('lists durations over time in minutes', () => {
    expect(durationSeries(all, 'all', now).map((p) => p.value)).toEqual([50, 40, 30]);
  });

  it('computes top-set and estimated 1RM per session', () => {
    const p = exerciseProgress(all, 'bench', 'all', now);
    expect(p).toHaveLength(2);
    expect(p[0].topSet).toBe(100);
    expect(p[0].e1rm).toBeCloseTo(116.667, 2);
    expect(p[1].topSet).toBe(105);
    expect(p[1].e1rm).toBeCloseTo(Math.max(105 * 1.1, 90 * (1 + 8 / 30)), 5);
  });

  it('lists performed exercises by frequency', () => {
    expect(performedExerciseIds(all).sort()).toEqual(['bench', 'row']);
    expect(performedExerciseIds([w1, w2])).toEqual(['bench', 'row']);
  });

  it('builds a bodyweight series, latest entry per day', () => {
    const s = bodyweightSeries(
      [
        { id: 'a', date: '2026-01-05', weight: 80, updatedAt: 1 },
        { id: 'b', date: '2026-01-05', weight: 81, updatedAt: 2 },
        { id: 'c', date: '2026-01-03', weight: 82, updatedAt: 1 },
        { id: 'd', date: '2026-01-04', weight: 99, updatedAt: 1, deletedAt: 5 },
      ],
      'all',
      now,
    );
    expect(s.map((p) => p.value)).toEqual([82, 81]);
  });
});
