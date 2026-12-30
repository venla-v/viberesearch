import type { Point } from './types';

const DAY = 86400000;
export const MIN_SESSIONS = 4;
export const MIN_SPAN_DAYS = 21;

export interface Prediction { points: Point[]; perWeek: number }

/**
 * Least-squares trend line over (time, value), projected `days` ahead from the last point.
 * Returns null when there is too little history for a meaningful estimate.
 * Swap this function for a better model later; the UI only depends on Prediction.
 */
export function predict(series: Point[], days = 56): Prediction | null {
  if (series.length < MIN_SESSIONS) return null;
  const t0 = series[0].t;
  const last = series[series.length - 1].t;
  if ((last - t0) / DAY < MIN_SPAN_DAYS) return null;
  const xs = series.map((p) => (p.t - t0) / DAY);
  const ys = series.map((p) => p.value);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  const slope = den ? num / den : 0;
  const at = (t: number) => Math.max(0, my + slope * ((t - t0) / DAY - mx));
  const steps = 4;
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const t = last + (days * DAY * i) / steps;
    return { t, value: at(t) };
  });
  return { points, perWeek: slope * 7 };
}
