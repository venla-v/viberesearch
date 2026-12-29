import { describe, expect, it } from 'vitest';
import { createLinearTrendPredictor, defaultPredictor, linearRegression } from '../prediction';
import { DAY } from './fixtures';

const t0 = new Date(2026, 0, 1).getTime();
const weekly = (values: number[]) => values.map((value, i) => ({ t: t0 + i * 7 * DAY, value }));

describe('linear regression', () => {
  it('fits a perfect line', () => {
    const fit = linearRegression([
      { t: 0, value: 1 },
      { t: 1, value: 3 },
      { t: 2, value: 5 },
    ])!;
    expect(fit.slope).toBeCloseTo(2, 9);
    expect(fit.intercept).toBeCloseTo(1, 9);
    expect(fit.r2).toBeCloseTo(1, 9);
  });
  it('returns null for degenerate input', () => {
    expect(linearRegression([{ t: 0, value: 1 }])).toBeNull();
    expect(linearRegression([{ t: 5, value: 1 }, { t: 5, value: 2 }])).toBeNull();
  });
});

describe('progress prediction (FR-28, FR-29, TR-7)', () => {
  it('is not shown with too few sessions', () => {
    const r = defaultPredictor.predict(weekly([100, 102, 104, 106]), t0 + 30 * DAY);
    expect(r).toEqual({ status: 'insufficient', needSessions: 1, needDays: 0 });
  });

  it('is not shown when history spans too few days', () => {
    const pts = [0, 1, 2, 3, 4, 5].map((i) => ({ t: t0 + i * 2 * DAY, value: 100 + i }));
    const r = defaultPredictor.predict(pts, t0 + 10 * DAY);
    expect(r.status).toBe('insufficient');
    if (r.status === 'insufficient') expect(r.needDays).toBe(11);
  });

  it('projects a steady trend forward', () => {
    const pts = weekly([100, 102.5, 105, 107.5, 110]);
    const now = pts[4].t;
    const r = defaultPredictor.predict(pts, now);
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.slopePerWeek).toBeCloseTo(2.5, 6);
    expect(r.r2).toBeCloseTo(1, 6);
    expect(r.n).toBe(5);
    expect(r.projected[0]).toEqual({ t: now, value: expect.closeTo(110, 6) });
    const lastProjected = r.projected[r.projected.length - 1];
    expect(lastProjected.t).toBe(now + 56 * DAY);
    expect(lastProjected.value).toBeCloseTo(110 + 2.5 * 8, 6);
  });

  it('never projects below zero and uses only the recent window', () => {
    const p = createLinearTrendPredictor({ windowDays: 28, minSessions: 3, minSpanDays: 14 });
    const old = { t: t0 - 400 * DAY, value: 500 };
    const r = p.predict([old, ...weekly([30, 20, 10, 5])], t0 + 21 * DAY);
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.n).toBe(4);
    expect(Math.min(...r.projected.map((x) => x.value))).toBe(0);
  });

  it('is not shown when all data is older than the window', () => {
    const pts = weekly([100, 101, 102, 103, 104, 105]);
    const r = defaultPredictor.predict(pts, pts[5].t + 365 * DAY);
    expect(r.status).toBe('insufficient');
  });

  it('extends projection past today when the last session was a while ago', () => {
    const pts = weekly([100, 101, 102, 103, 104]);
    const now = pts[4].t + 30 * DAY;
    const r = defaultPredictor.predict(pts, now);
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.projected[0].t).toBe(pts[4].t);
    expect(r.projected[r.projected.length - 1].t).toBe(now + 56 * DAY);
  });
});
