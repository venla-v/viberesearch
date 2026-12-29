// Progress prediction (FR-28, FR-29, TR-6..TR-8).
//
// The first version fits an ordinary least-squares trend line to recent
// sessions and extends it into the future. It is deliberately simple and
// explainable. Any other model can be plugged in by implementing `Predictor`;
// the UI only consumes `PredictionResult`.

import { DAY_MS } from './dates';
import type { Point } from './stats';

export interface PredictionOptions {
  now: number;
  /** How far ahead to project, in days. */
  horizonDays: number;
}

export type IneligibleReason = 'notEnoughSessions' | 'notEnoughTime' | 'staleData';

export interface PredictionEligibility {
  eligible: boolean;
  reason?: IneligibleReason;
  sessionsNeeded?: number;
  daysNeeded?: number;
}

export interface PredictionResult extends PredictionEligibility {
  /** Projected points from the last data point to now + horizon. */
  projection: Point[];
  /** Trend per 30 days in kg. */
  slopePer30Days: number;
  /** Goodness of fit 0..1, used to explain how reliable the trend is. */
  r2: number;
  /** Number of sessions the model used. */
  sessionsUsed: number;
}

export interface Predictor {
  id: string;
  predict(points: Point[], options: PredictionOptions): PredictionResult;
}

export const MIN_SESSIONS = 4;
export const MIN_SPAN_DAYS = 21;
/** Only the recent trend is relevant; older sessions are ignored. */
export const LOOKBACK_DAYS = 180;
/** If the last session is older than this, a projection would be misleading. */
export const MAX_STALENESS_DAYS = 90;

export function checkEligibility(points: Point[], now: number): PredictionEligibility {
  const recent = points.filter((p) => p.t >= now - LOOKBACK_DAYS * DAY_MS && p.t <= now);
  const last = points[points.length - 1];
  if (last && now - last.t > MAX_STALENESS_DAYS * DAY_MS) return { eligible: false, reason: 'staleData' };
  if (recent.length < MIN_SESSIONS) {
    return { eligible: false, reason: 'notEnoughSessions', sessionsNeeded: MIN_SESSIONS - recent.length };
  }
  const span = ((recent[recent.length - 1] as Point).t - (recent[0] as Point).t) / DAY_MS;
  if (span < MIN_SPAN_DAYS) {
    return { eligible: false, reason: 'notEnoughTime', daysNeeded: Math.ceil(MIN_SPAN_DAYS - span) };
  }
  return { eligible: true };
}

export interface LinearFit {
  slope: number; // value per ms
  intercept: number; // value at t = 0 (relative to origin)
  origin: number;
  r2: number;
}

/** Ordinary least squares. Times are shifted to `origin` for numeric stability. */
export function linearRegression(points: Point[]): LinearFit | null {
  const n = points.length;
  if (n < 2) return null;
  const origin = (points[0] as Point).t;
  let sx = 0;
  let sy = 0;
  for (const p of points) {
    sx += p.t - origin;
    sy += p.value;
  }
  const mx = sx / n;
  const my = sy / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const p of points) {
    const dx = p.t - origin - mx;
    const dy = p.value - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const r2 = syy === 0 ? 1 : (sxy * sxy) / (sxx * syy);
  return { slope, intercept, origin, r2 };
}

export function evaluateFit(fit: LinearFit, t: number): number {
  return fit.intercept + fit.slope * (t - fit.origin);
}

export const linearTrendPredictor: Predictor = {
  id: 'linear-trend-v1',
  predict(points, { now, horizonDays }) {
    const sorted = [...points].sort((a, b) => a.t - b.t);
    const eligibility = checkEligibility(sorted, now);
    const empty: PredictionResult = { ...eligibility, projection: [], slopePer30Days: 0, r2: 0, sessionsUsed: 0 };
    if (!eligibility.eligible) return empty;
    const recent = sorted.filter((p) => p.t >= now - LOOKBACK_DAYS * DAY_MS && p.t <= now);
    const fit = linearRegression(recent);
    if (!fit) return { ...empty, eligible: false, reason: 'notEnoughTime' };
    const last = recent[recent.length - 1] as Point;
    const end = now + horizonDays * DAY_MS;
    const steps = Math.max(2, Math.ceil(horizonDays / 7) + 1);
    const projection: Point[] = [];
    for (let i = 0; i < steps; i++) {
      const t = last.t + ((end - last.t) * i) / (steps - 1);
      projection.push({ t, value: Math.max(0, evaluateFit(fit, t)) });
    }
    return {
      eligible: true,
      projection,
      slopePer30Days: fit.slope * 30 * DAY_MS,
      r2: fit.r2,
      sessionsUsed: recent.length,
    };
  },
};

/** The predictor the app uses. Swap this to change the model (TR-8). */
export const defaultPredictor: Predictor = linearTrendPredictor;
