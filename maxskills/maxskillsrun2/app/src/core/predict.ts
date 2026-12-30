import { Point } from './stats';

const DAY = 86400000;

/**
 * Prediction contract (TR-8): any model taking dated values and returning projected points
 * (or null when there is not enough data) can replace `linearTrend` without UI changes.
 */
export type Predictor = (points: Point[], now?: number) => Prediction | null;
export interface Prediction { points: Point[]; perWeek: number }

export const MIN_SESSIONS = 4;
export const MIN_SPAN_DAYS = 14;
const LOOKBACK_DAYS = 120;
const HORIZON_DAYS = 56;

/**
 * Least-squares line over the last ~4 months of results (TR-6), projected 8 weeks ahead.
 * Shown only with >= 4 sessions spread over >= 2 weeks (TR-7, FR-29).
 */
export const linearTrend: Predictor = (all, now = Date.now()) => {
  const pts = all.filter(p => p.x >= now - LOOKBACK_DAYS * DAY && p.x <= now);
  if (pts.length < MIN_SESSIONS) return null;
  const xs = pts.map(p => (p.x - now) / DAY);
  if (Math.max(...xs) - Math.min(...xs) < MIN_SPAN_DAYS) return null;
  const n = pts.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = pts.reduce((a, p) => a + p.y, 0) / n;
  let sxy = 0, sxx = 0;
  pts.forEach((p, i) => { sxy += (xs[i] - mx) * (p.y - my); sxx += (xs[i] - mx) ** 2; });
  const slope = sxy / sxx;
  const at = (day: number) => Math.max(0, my + slope * (day - mx));
  const start = xs[xs.length - 1];
  const points = [0, 1, 2, 3, 4].map(i => {
    const day = start + ((HORIZON_DAYS - start) * i) / 4;
    return { x: now + day * DAY, y: at(day) };
  });
  return { points, perWeek: slope * 7 };
};
