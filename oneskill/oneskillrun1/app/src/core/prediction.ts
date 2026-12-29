import type { Point } from './stats';

/**
 * Progress prediction (FR-28, FR-29, TR-6..TR-8).
 *
 * The UI only depends on the `Predictor` interface, so the linear trend below can
 * be swapped for a more advanced model later without UI changes (TR-8).
 */

export interface PredictionOk {
  status: 'ok';
  /** Trend line over the observed period (two end points). */
  fitted: Point[];
  /** Projected future values, starting at the last observation. */
  projected: Point[];
  /** Change per week in the input unit (kg). */
  slopePerWeek: number;
  /** Goodness of fit, 0..1; shown to help users judge reliability. */
  r2: number;
  /** Number of observations used. */
  n: number;
}

export interface PredictionInsufficient {
  status: 'insufficient';
  /** Sessions still needed, and days of history still needed (0 when satisfied). */
  needSessions: number;
  needDays: number;
}

export type PredictionResult = PredictionOk | PredictionInsufficient;

export interface Predictor {
  predict(points: Point[], now: number): PredictionResult;
}

export interface LinearTrendOptions {
  /** Minimum number of sessions with data (TR-7). */
  minSessions: number;
  /** Minimum span between first and last data point, in days (TR-7). */
  minSpanDays: number;
  /** Only data from the last `windowDays` (counted back from today) is fitted, so old plateaus do not dominate. */
  windowDays: number;
  /** How far ahead to project. */
  horizonDays: number;
  /** Number of projected points. */
  steps: number;
}

export const DEFAULT_PREDICTION_OPTIONS: LinearTrendOptions = {
  minSessions: 5,
  minSpanDays: 21,
  windowDays: 180,
  horizonDays: 56,
  steps: 8,
};

const DAY = 24 * 60 * 60 * 1000;

export interface LinearFit {
  slope: number;
  intercept: number;
  r2: number;
}

/** Ordinary least squares fit of value against time. */
export function linearRegression(points: Point[]): LinearFit | null {
  const n = points.length;
  if (n < 2) return null;
  // Centre x for numerical stability with large epoch values.
  const x0 = points[0].t;
  let sx = 0;
  let sy = 0;
  for (const p of points) {
    sx += p.t - x0;
    sy += p.value;
  }
  const mx = sx / n;
  const my = sy / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const p of points) {
    const dx = p.t - x0 - mx;
    const dy = p.value - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * (mx + x0);
  const r2 = syy === 0 ? 1 : (sxy * sxy) / (sxx * syy);
  return { slope, intercept, r2 };
}

export function createLinearTrendPredictor(options: Partial<LinearTrendOptions> = {}): Predictor {
  const o = { ...DEFAULT_PREDICTION_OPTIONS, ...options };
  return {
    predict(allPoints, now) {
      const sorted = allPoints.filter((p) => Number.isFinite(p.value)).sort((a, b) => a.t - b.t);
      const last = sorted[sorted.length - 1];
      // The window ends today, so a trend from long-abandoned training is not projected.
      const windowed = last ? sorted.filter((p) => p.t >= now - o.windowDays * DAY) : [];
      const span = windowed.length ? (windowed[windowed.length - 1].t - windowed[0].t) / DAY : 0;
      const needSessions = Math.max(0, o.minSessions - windowed.length);
      const needDays = Math.max(0, Math.ceil(o.minSpanDays - span));
      const fit = needSessions === 0 && needDays === 0 ? linearRegression(windowed) : null;
      if (!fit) return { status: 'insufficient', needSessions, needDays };

      const at = (t: number) => Math.max(0, fit.slope * t + fit.intercept);
      // Project from the last observation to `horizonDays` after today.
      const end = Math.max(now, last.t) + o.horizonDays * DAY;
      const projected: Point[] = [];
      for (let i = 0; i <= o.steps; i++) {
        const t = last.t + ((end - last.t) * i) / o.steps;
        projected.push({ t, value: at(t) });
      }
      return {
        status: 'ok',
        fitted: [
          { t: windowed[0].t, value: at(windowed[0].t) },
          { t: last.t, value: at(last.t) },
        ],
        projected,
        slopePerWeek: fit.slope * 7 * DAY,
        r2: fit.r2,
        n: windowed.length,
      };
    },
  };
}

export const defaultPredictor: Predictor = createLinearTrendPredictor();
