import { describe, expect, it } from 'vitest';
import { linearFit, predictor } from '../prediction';
import { DAY, NOW } from './helpers';

const pts = (values: number[], everyDays = 7) =>
  values.map((value, i) => ({ t: NOW - (values.length - 1 - i) * everyDays * DAY, value }));

describe('progress prediction', () => {
  it('fits an exact line', () => {
    const { slope, intercept } = linearFit([{ t: 0, value: 1 }, { t: 1, value: 3 }, { t: 2, value: 5 }]);
    expect(slope).toBeCloseTo(2);
    expect(intercept).toBeCloseTo(1);
  });

  it('is not shown with too few sessions', () => {
    const p = predictor.predict(pts([100, 102, 104]), { now: NOW });
    expect(p).toMatchObject({ available: false, reason: 'not-enough-sessions', sessions: 3 });
  });

  it('is not shown when sessions span too little time', () => {
    const p = predictor.predict(pts([100, 101, 102, 103, 104], 2), { now: NOW });
    expect(p).toMatchObject({ available: false, reason: 'not-enough-time' });
  });

  it('projects a steady weekly gain forward', () => {
    const p = predictor.predict(pts([100, 102.5, 105, 107.5, 110]), { now: NOW, horizonDays: 28 });
    expect(p.available).toBe(true);
    if (!p.available) return;
    expect(p.slopePerWeek).toBeCloseTo(2.5, 6);
    expect(p.projected).toHaveLength(5); // today + 4 weeks
    expect(p.projected[0].value).toBeCloseTo(110, 6);
    expect(p.projected[4].value).toBeCloseTo(120, 6);
    expect(p.projected[4].t - p.projected[0].t).toBe(28 * DAY);
  });

  it('ignores sessions older than the lookback window', () => {
    const old = { t: NOW - 400 * DAY, value: 10 };
    const p = predictor.predict([old, ...pts([100, 100, 100, 100])], { now: NOW });
    expect(p.available && p.slopePerWeek).toBeCloseTo(0, 6);
  });

  it('never projects below zero', () => {
    const p = predictor.predict(pts([40, 30, 20, 10]), { now: NOW, horizonDays: 56 });
    expect(p.available && p.projected.every((x) => x.value >= 0)).toBe(true);
  });
});

describe('prediction on realistic history', () => {
  it('is available for the sample history and trends upward', async () => {
    const { sampleHistory } = await import('../sampleData');
    const { exerciseProgress } = await import('../stats');
    const { workouts } = sampleHistory(NOW);
    const pts = exerciseProgress(workouts, 'builtin:squat', 'all', NOW).map((p) => ({ t: p.t, value: p.e1rmKg }));
    const p = predictor.predict(pts, { now: NOW });
    expect(p.available).toBe(true);
    expect(p.available && p.slopePerWeek).toBeGreaterThan(0);
  });
});
