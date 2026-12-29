import { createLinearTrendPredictor, defaultPredictor, linearRegression } from '../prediction';
import { generateSampleData } from '../sampleData';
import { exerciseProgress, type ProgressPoint } from '../stats';
import { DAY, T0 } from './fixtures';

function pts(values: [dayOffset: number, top: number, e1rm: number][]): ProgressPoint[] {
  return values.map(([d, top, e1rm], i) => ({
    t: T0 + d * DAY,
    workoutId: `w${i}`,
    topSetKg: top,
    topSetReps: 5,
    e1rmKg: e1rm,
  }));
}

describe('linear regression', () => {
  it('fits an exact line', () => {
    const fit = linearRegression([
      { t: 0, value: 1 },
      { t: 1, value: 3 },
      { t: 2, value: 5 },
    ]);
    expect(fit.slope).toBeCloseTo(2);
    expect(fit.intercept).toBeCloseTo(1);
  });
  it('is flat when all x are equal', () => {
    expect(linearRegression([{ t: 5, value: 1 }, { t: 5, value: 3 }]).slope).toBe(0);
  });
});

describe('progress prediction', () => {
  const steady = pts([
    [0, 100, 110],
    [7, 102.5, 112.5],
    [14, 105, 115],
    [21, 107.5, 117.5],
  ]);
  const now = T0 + 21 * DAY;

  it('projects both e1RM and top-set weight along the trend', () => {
    const r = defaultPredictor.predict(steady, now, 28);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.sessionsUsed).toBe(4);
    expect(r.topSet.slopePerWeek).toBeCloseTo(2.5);
    expect(r.e1rm.slopePerWeek).toBeCloseTo(2.5);
    expect(r.topSet.valueAtHorizon).toBeCloseTo(117.5);
    expect(r.e1rm.valueAtHorizon).toBeCloseTo(127.5);
    expect(r.topSet.projected[0].t).toBe(steady[3].t);
    expect(r.topSet.projected[r.topSet.projected.length - 1].t).toBe(now + 28 * DAY);
  });

  it('is not shown with too few sessions', () => {
    const r = defaultPredictor.predict(steady.slice(0, 3), now, 28);
    expect(r).toMatchObject({ ok: false, reason: 'not-enough-sessions', sessionsUsed: 3 });
  });

  it('is not shown when sessions span too short a time', () => {
    const crowded = pts([
      [0, 100, 110],
      [2, 100, 110],
      [4, 100, 110],
      [6, 100, 110],
      [8, 100, 110],
    ]);
    expect(defaultPredictor.predict(crowded, T0 + 8 * DAY, 28)).toMatchObject({ ok: false, reason: 'not-enough-span' });
  });

  it('ignores sessions older than the window', () => {
    const p = createLinearTrendPredictor({ minSessions: 4, minSpanDays: 14, windowDays: 10 });
    expect(p.predict(steady, now, 28)).toMatchObject({ ok: false, sessionsUsed: 2 });
  });

  it('never predicts negative weights', () => {
    const falling = pts([
      [0, 40, 40],
      [7, 30, 30],
      [14, 20, 20],
      [21, 10, 10],
    ]);
    const r = defaultPredictor.predict(falling, now, 365);
    expect(r.ok && r.topSet.valueAtHorizon).toBe(0);
  });
});

describe('sample data', () => {
  it('produces enough history for a prediction', () => {
    const now = T0 + 100 * DAY;
    const { workouts } = generateSampleData(now);
    const r = defaultPredictor.predict(exerciseProgress(workouts, 'bi-bench-press', 'all', now), now, 56);
    expect(r.ok).toBe(true);
    expect(r.ok && r.e1rm.slopePerWeek).toBeGreaterThan(0);
  });
});
