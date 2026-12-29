import { describe, expect, it } from 'vitest';
import { checkEligibility, defaultPredictor, evaluateFit, linearRegression, MIN_SESSIONS } from '../prediction';
import type { Point } from '../stats';
import { DAY, T0 } from './helpers';

const NOW = T0;

function series(n: number, everyDays: number, start: number, perSession: number): Point[] {
  // n sessions ending today, increasing by perSession each time.
  return Array.from({ length: n }, (_, i) => ({
    t: NOW - (n - 1 - i) * everyDays * DAY,
    value: start + i * perSession,
  }));
}

describe('linear regression', () => {
  it('fits a perfect line', () => {
    const pts = series(5, 7, 100, 2.5);
    const fit = linearRegression(pts)!;
    expect(fit.r2).toBeCloseTo(1, 10);
    expect(evaluateFit(fit, NOW + 7 * DAY)).toBeCloseTo(112.5, 6);
  });

  it('returns null for fewer than 2 points or a single timestamp', () => {
    expect(linearRegression([{ t: 0, value: 1 }])).toBeNull();
    expect(
      linearRegression([
        { t: 5, value: 1 },
        { t: 5, value: 2 },
      ]),
    ).toBeNull();
  });

  it('gives r2 = 1 for flat data', () => {
    expect(linearRegression(series(4, 7, 100, 0))!.r2).toBe(1);
  });
});

describe('eligibility (FR-29, TR-7)', () => {
  it('requires a minimum number of sessions', () => {
    const e = checkEligibility(series(MIN_SESSIONS - 1, 10, 100, 1), NOW);
    expect(e).toMatchObject({ eligible: false, reason: 'notEnoughSessions', sessionsNeeded: 1 });
  });

  it('requires the sessions to span a few weeks', () => {
    const e = checkEligibility(series(6, 2, 100, 1), NOW); // 10 days
    expect(e).toMatchObject({ eligible: false, reason: 'notEnoughTime', daysNeeded: 11 });
  });

  it('rejects stale data', () => {
    const pts = series(6, 7, 100, 1).map((p) => ({ ...p, t: p.t - 120 * DAY }));
    expect(checkEligibility(pts, NOW)).toMatchObject({ eligible: false, reason: 'staleData' });
  });

  it('accepts enough recent sessions over three weeks', () => {
    expect(checkEligibility(series(4, 7, 100, 1), NOW).eligible).toBe(true);
  });

  it('only counts sessions inside the lookback window', () => {
    const old = series(10, 7, 50, 1).map((p) => ({ ...p, t: p.t - 300 * DAY }));
    const recent = series(2, 7, 100, 1);
    expect(checkEligibility([...old, ...recent], NOW)).toMatchObject({ eligible: false, reason: 'notEnoughSessions' });
  });
});

describe('default predictor (FR-28)', () => {
  it('projects the trend forward to the horizon', () => {
    const r = defaultPredictor.predict(series(6, 7, 100, 2.5), { now: NOW, horizonDays: 56 });
    expect(r.eligible).toBe(true);
    expect(r.sessionsUsed).toBe(6);
    expect(r.projection[0]!.t).toBe(NOW);
    expect(r.projection[0]!.value).toBeCloseTo(112.5, 6);
    const last = r.projection[r.projection.length - 1]!;
    expect(last.t).toBe(NOW + 56 * DAY);
    expect(last.value).toBeCloseTo(112.5 + 8 * 2.5, 6);
    expect(r.slopePer30Days).toBeCloseTo((2.5 / 7) * 30, 6);
  });

  it('never projects negative weights', () => {
    const r = defaultPredictor.predict(series(6, 7, 20, -4), { now: NOW, horizonDays: 365 });
    expect(r.projection.every((p) => p.value >= 0)).toBe(true);
  });

  it('returns no projection when not eligible', () => {
    const r = defaultPredictor.predict(series(2, 7, 100, 1), { now: NOW, horizonDays: 56 });
    expect(r.eligible).toBe(false);
    expect(r.projection).toEqual([]);
  });

  it('accepts unsorted input', () => {
    const pts = series(5, 7, 100, 2).reverse();
    expect(defaultPredictor.predict(pts, { now: NOW, horizonDays: 28 }).eligible).toBe(true);
  });
});
