import { linearRegression, linearTrendModel, MIN_SESSIONS } from '../prediction';
import { DAY, T0 } from './helpers';

describe('linear regression', () => {
  it('fits a perfect line', () => {
    const f = linearRegression([0, 1, 2, 3], [10, 12, 14, 16]);
    expect(f.slope).toBeCloseTo(2);
    expect(f.intercept).toBeCloseTo(10);
    expect(f.r2).toBeCloseTo(1);
    expect(f.residualStd).toBeCloseTo(0);
  });
  it('handles a flat line', () => {
    const f = linearRegression([0, 1, 2], [5, 5, 5]);
    expect(f.slope).toBe(0);
    expect(f.r2).toBe(1);
  });
});

describe('progress prediction (FR-28, FR-29, TR-6, TR-7)', () => {
  const pts = (n: number, everyDays: number, start = 100, perSession = 2.5) =>
    Array.from({ length: n }, (_, i) => ({ t: T0 + i * everyDays * DAY, value: start + i * perSession }));

  it('is not shown with too few sessions', () => {
    const r = linearTrendModel.predict(pts(MIN_SESSIONS - 1, 10), { now: T0 + 40 * DAY });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('not-enough-sessions');
  });

  it('is not shown when history spans too short a time', () => {
    const r = linearTrendModel.predict(pts(6, 2), { now: T0 + 12 * DAY });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('not-enough-time');
  });

  it('projects the trend forward', () => {
    // +2.5 kg per week
    const history = pts(6, 7);
    const lastT = history[5].t;
    const r = linearTrendModel.predict(history, { now: lastT, horizonDays: 28 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const p = r.prediction;
    expect(p.slopePerWeek).toBeCloseTo(2.5);
    expect(p.r2).toBeCloseTo(1);
    expect(p.points[0].t).toBe(lastT);
    expect(p.points[0].value).toBeCloseTo(112.5);
    const last = p.points[p.points.length - 1];
    expect(last.t).toBe(lastT + 28 * DAY);
    expect(last.value).toBeCloseTo(122.5);
    expect(p.basedOnSessions).toBe(6);
    // band brackets the prediction
    p.points.forEach((pt, i) => {
      expect(p.lower[i].value).toBeLessThanOrEqual(pt.value);
      expect(p.upper[i].value).toBeGreaterThanOrEqual(pt.value);
    });
  });

  it('ignores history older than the fit window', () => {
    const old = { t: T0 - 400 * DAY, value: 20 };
    const r = linearTrendModel.predict([old, ...pts(6, 7)], { now: T0 + 35 * DAY });
    expect(r.ok && r.prediction.basedOnSessions).toBe(6);
  });

  it('never predicts negative weights', () => {
    const r = linearTrendModel.predict(pts(6, 7, 20, -5), { now: T0 + 35 * DAY, horizonDays: 365 });
    expect(r.ok).toBe(true);
    if (r.ok) r.prediction.points.forEach((p) => expect(p.value).toBeGreaterThanOrEqual(0));
  });
});
