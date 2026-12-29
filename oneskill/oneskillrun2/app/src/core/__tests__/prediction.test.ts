import { describe, expect, it } from 'vitest';
import { eligibility, linearFit, linearTrendModel, MIN_SESSIONS, predictExercise, type PredictionModel } from '../prediction';
import { DAY, NOW, session, set } from './fixtures';

describe('linear fit', () => {
  it('recovers an exact line', () => {
    const pts = [0, 7, 14, 21].map((d) => ({ t: NOW + d * DAY, value: 100 + d * 0.5 }));
    const fit = linearFit(pts)!;
    expect(fit.slope * DAY).toBeCloseTo(0.5, 9);
    expect(fit.intercept + fit.slope * NOW).toBeCloseTo(100, 6);
    expect(fit.residualStd).toBeCloseTo(0, 9);
  });
  it('returns null when all points share a time', () => {
    expect(linearFit([{ t: 1, value: 1 }, { t: 1, value: 2 }])).toBeNull();
  });
});

describe('eligibility (FR-29, TR-7)', () => {
  it('requires enough sessions over enough days', () => {
    const pts = (n: number, gap: number) => Array.from({ length: n }, (_, i) => ({ t: NOW + i * gap * DAY, value: 100 }));
    expect(eligibility(pts(MIN_SESSIONS - 1, 7)).ok).toBe(false);
    expect(eligibility(pts(MIN_SESSIONS, 1)).ok).toBe(false); // 4 sessions in 3 days
    expect(eligibility(pts(MIN_SESSIONS, 5)).ok).toBe(true);
    expect(eligibility([]).ok).toBe(false);
  });
});

describe('linear trend model (FR-28)', () => {
  it('projects the trend forward with an uncertainty band', () => {
    const pts = [0, 7, 14, 21, 28].map((d, i) => ({ t: NOW + d * DAY, value: 100 + i * 2.5 + (i % 2 ? 0.5 : -0.5) }));
    const p = linearTrendModel.predict(pts, { horizonDays: 28, stepDays: 7 })!;
    expect(p).not.toBeNull();
    expect(p.points).toHaveLength(5);
    expect(p.points[0].t).toBe(NOW + 28 * DAY);
    expect(p.slopePerWeekKg).toBeGreaterThan(2);
    expect(p.points[4].value).toBeGreaterThan(p.points[0].value);
    for (const q of p.points) {
      expect(q.low).toBeLessThanOrEqual(q.value);
      expect(q.high).toBeGreaterThanOrEqual(q.value);
    }
  });
  it('never predicts negative weights', () => {
    const pts = [0, 7, 14, 21].map((d) => ({ t: NOW + d * DAY, value: 40 - d * 1.5 }));
    const p = linearTrendModel.predict(pts, { horizonDays: 56, stepDays: 7 })!;
    expect(p.points.every((q) => q.value >= 0 && q.low >= 0)).toBe(true);
  });
  it('returns null without enough data', () => {
    expect(linearTrendModel.predict([{ t: NOW, value: 100 }], { horizonDays: 28, stepDays: 7 })).toBeNull();
  });
});

describe('predictExercise', () => {
  const sessions = [0, 7, 14, 21, 28].map((d, i) =>
    session(`s${i}`, NOW - (28 - d) * DAY, [{ exerciseId: 'bench', sets: [set(5, 60 + i * 2.5), set(8, 50)] }]),
  );
  it('predicts both top-set weight and estimated 1RM', () => {
    const p = predictExercise(sessions, 'bench');
    expect(p.eligibility.ok).toBe(true);
    expect(p.topSet!.slopePerWeekKg).toBeCloseTo(2.5, 6);
    expect(p.e1rm!.points[0].value).toBeGreaterThan(p.topSet!.points[0].value);
    expect(p.history).toHaveLength(5);
  });
  it('shows nothing for a rarely done exercise', () => {
    const p = predictExercise(sessions.slice(0, 2), 'bench');
    expect(p.eligibility.ok).toBe(false);
    expect(p.topSet).toBeNull();
    expect(p.e1rm).toBeNull();
  });
  it('accepts a replacement model (TR-8)', () => {
    const flat: PredictionModel = {
      name: 'flat',
      predict: (h) => ({ model: 'flat', points: [], slopePerWeekKg: 0, currentTrendKg: h[h.length - 1].value }),
    };
    expect(predictExercise(sessions, 'bench', { model: flat }).topSet?.model).toBe('flat');
  });
});
