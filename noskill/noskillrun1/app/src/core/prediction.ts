import type { Point } from './stats';

/**
 * Progress prediction (FR-28, FR-29, TR-6 … TR-8).
 *
 * The UI only depends on the `PredictionModel` interface and `Prediction`
 * result, so the linear trend below can be replaced with a more advanced model
 * later without touching any screen (TR-8).
 */

export interface PredictionOptions {
  now: number;
  /** How far ahead to project, in days. */
  horizonDays?: number;
}

export interface Prediction {
  /** Projected points from the last data point to now + horizon. */
  points: Point[];
  /** Lower/upper band (same t values as points). */
  lower: Point[];
  upper: Point[];
  /** Change per week in the same unit as the input (kg). */
  slopePerWeek: number;
  /** Goodness of fit 0..1. */
  r2: number;
  basedOnSessions: number;
}

export type PredictionResult =
  | { ok: true; prediction: Prediction }
  | { ok: false; reason: 'not-enough-sessions' | 'not-enough-time'; needSessions: number; needDays: number };

export interface PredictionModel {
  id: string;
  /** Short explanation shown to the user. */
  description: string;
  predict(history: Point[], opts: PredictionOptions): PredictionResult;
}

const DAY = 86_400_000;

/** TR-7: minimum history before a prediction is shown. */
export const MIN_SESSIONS = 4;
export const MIN_SPAN_DAYS = 21;
/** Only recent history is used, so old plateaus do not dominate the trend. */
export const FIT_WINDOW_DAYS = 180;
export const DEFAULT_HORIZON_DAYS = 56;

export interface LinearFit {
  slope: number;
  intercept: number;
  r2: number;
  residualStd: number;
}

/** Ordinary least squares fit of y = intercept + slope·x. */
export function linearRegression(xs: number[], ys: number[]): LinearFit {
  const n = xs.length;
  if (n === 0 || n !== ys.length) throw new Error('Invalid input');
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  const slope = sxx === 0 ? 0 : sxy / sxx;
  const intercept = my - slope * mx;
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const r = ys[i] - (intercept + slope * xs[i]);
    sse += r * r;
  }
  const r2 = syy === 0 ? 1 : Math.max(0, 1 - sse / syy);
  const residualStd = n > 2 ? Math.sqrt(sse / (n - 2)) : 0;
  return { slope, intercept, r2, residualStd };
}

export const linearTrendModel: PredictionModel = {
  id: 'linear-trend-v1',
  description:
    'A straight trend line fitted to your sessions from the last 6 months, extended into the future. The shaded band shows the typical variation around the trend.',
  predict(history, opts) {
    const horizon = opts.horizonDays ?? DEFAULT_HORIZON_DAYS;
    const sorted = history.filter((p) => Number.isFinite(p.value)).sort((a, b) => a.t - b.t);
    const lastT = sorted.length > 0 ? sorted[sorted.length - 1].t : opts.now;
    const recent = sorted.filter((p) => p.t >= lastT - FIT_WINDOW_DAYS * DAY);
    if (recent.length < MIN_SESSIONS) {
      return { ok: false, reason: 'not-enough-sessions', needSessions: MIN_SESSIONS, needDays: MIN_SPAN_DAYS };
    }
    const spanDays = (recent[recent.length - 1].t - recent[0].t) / DAY;
    if (spanDays < MIN_SPAN_DAYS) {
      return { ok: false, reason: 'not-enough-time', needSessions: MIN_SESSIONS, needDays: MIN_SPAN_DAYS };
    }
    const t0 = recent[0].t;
    const xs = recent.map((p) => (p.t - t0) / DAY);
    const ys = recent.map((p) => p.value);
    const fit = linearRegression(xs, ys);

    const start = lastT;
    const end = Math.max(opts.now, lastT) + horizon * DAY;
    const steps = 8;
    const points: Point[] = [];
    const lower: Point[] = [];
    const upper: Point[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = start + ((end - start) * i) / steps;
      const x = (t - t0) / DAY;
      const y = Math.max(0, fit.intercept + fit.slope * x);
      // Band widens with distance from the data, so far-future values look less certain.
      const distance = Math.max(0, (t - lastT) / DAY);
      const spread = fit.residualStd * (1 + distance / Math.max(spanDays, 1));
      points.push({ t, value: y });
      lower.push({ t, value: Math.max(0, y - spread) });
      upper.push({ t, value: y + spread });
    }
    return {
      ok: true,
      prediction: {
        points,
        lower,
        upper,
        slopePerWeek: fit.slope * 7,
        r2: fit.r2,
        basedOnSessions: recent.length,
      },
    };
  },
};

/** The model used by the app. Swap here to change the method (TR-8). */
export const activePredictionModel: PredictionModel = linearTrendModel;
