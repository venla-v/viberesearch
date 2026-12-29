import { describe, expect, it } from 'vitest';
import { eligibility, getPredictor, linearRegression, predictSeries, setPredictor, linearTrendPredictor, MIN_SESSIONS } from '../prediction';
import type { Predictor } from '../prediction';
import { DAY, T0 } from './fixtures';

const weekly = (values: number[]) => values.map((value, i) => ({ t: T0 + i * 7 * DAY, value }));

describe('prediction', () => {
  it('fits a straight line exactly', () => {
    const fit = linearRegression(weekly([100, 102, 104, 106]))!;
    expect(fit.slopePerDay * 7).toBeCloseTo(2);
    expect(fit.intercept).toBeCloseTo(100);
    expect(linearRegression([{ t: 0, value: 1 }])).toBeNull();
  });

  it('requires enough sessions over enough time (FR-29, TR-7)', () => {
    expect(eligibility(weekly([100, 102, 104]))).toMatchObject({ ok: false, reason: 'too_few_sessions' });
    const sameWeek = [0, 1, 2, 3, 4].map((d) => ({ t: T0 + d * DAY, value: 100 + d }));
    expect(eligibility(sameWeek)).toMatchObject({ ok: false, reason: 'too_short_span' });
    expect(eligibility(weekly([100, 102, 104, 106])).ok).toBe(true);
    expect(predictSeries(weekly([100, 101])).result).toBeNull();
    expect(MIN_SESSIONS).toBeGreaterThanOrEqual(3);
  });

  it('projects the trend forward', () => {
    const { eligibility: e, result } = predictSeries(weekly([100, 102, 104, 106]), 28);
    expect(e.ok).toBe(true);
    expect(result!.slopePerWeek).toBeCloseTo(2);
    expect(result!.projected[0].t).toBe(T0 + 21 * DAY);
    expect(result!.projected.at(-1)!.value).toBeCloseTo(114);
    expect(result!.projected).toHaveLength(5);
  });

  it('never projects below zero and handles noisy data', () => {
    const r = linearTrendPredictor.predict(weekly([50, 30, 20, 5]), { horizonDays: 365 })!;
    expect(Math.min(...r.projected.map((p) => p.value))).toBe(0);
    const noisy = linearTrendPredictor.predict(weekly([100, 98, 104, 101, 106, 103]), { horizonDays: 56 })!;
    expect(noisy.slopePerWeek).toBeGreaterThan(0);
  });

  it('uses only recent history when there is enough of it', () => {
    // Old decline followed by recent steady increase: the recent trend dominates.
    const old = [0, 7, 14, 21].map((d) => ({ t: T0 + d * DAY, value: 120 - d }));
    const recent = [200, 207, 214, 221, 228].map((d, i) => ({ t: T0 + d * DAY, value: 80 + i * 2 }));
    const r = linearTrendPredictor.predict([...old, ...recent], { horizonDays: 28 })!;
    expect(r.slopePerWeek).toBeCloseTo(2);
  });

  it('can be replaced without changing callers (TR-8)', () => {
    const flat: Predictor = { id: 'flat', predict: (h) => ({ method: 'flat', fitted: [], projected: [h[h.length - 1]], slopePerWeek: 0 }) };
    setPredictor(flat);
    expect(predictSeries(weekly([1, 2, 3, 4])).result!.method).toBe('flat');
    setPredictor(linearTrendPredictor);
    expect(getPredictor().id).toBe('linear-trend');
  });
});
