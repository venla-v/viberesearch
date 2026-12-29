import type { Point } from './stats';

/**
 * Progress prediction (FR-28, FR-29, TR-6..TR-8).
 * The UI only talks to the `Predictor` interface, so the linear trend can be replaced by a more
 * advanced model later without touching any screen.
 */

export interface PredictionResult {
  method: string;
  /** Fitted trend over the history window that was used. */
  fitted: Point[];
  /** Projected future values, starting at the last data point. */
  projected: Point[];
  /** Change per week according to the model. */
  slopePerWeek: number;
}

export interface Predictor {
  id: string;
  predict(history: Point[], opts: { horizonDays: number }): PredictionResult | null;
}

const DAY = 24 * 3600 * 1000;

/** Minimum history before a prediction is shown (TR-7). */
export const MIN_SESSIONS = 4;
export const MIN_SPAN_DAYS = 21;
/** Only recent history is used, so old training phases do not dominate the trend. */
export const WINDOW_DAYS = 120;

export type Eligibility =
  | { ok: true }
  | { ok: false; reason: 'too_few_sessions' | 'too_short_span'; sessions: number; spanDays: number };

export function eligibility(history: Point[]): Eligibility {
  const pts = history.filter((p) => Number.isFinite(p.value) && p.value > 0);
  const spanDays = pts.length ? (Math.max(...pts.map((p) => p.t)) - Math.min(...pts.map((p) => p.t))) / DAY : 0;
  if (pts.length < MIN_SESSIONS) return { ok: false, reason: 'too_few_sessions', sessions: pts.length, spanDays };
  if (spanDays < MIN_SPAN_DAYS) return { ok: false, reason: 'too_short_span', sessions: pts.length, spanDays };
  return { ok: true };
}

/** Ordinary least squares fit of value against time in days. */
export function linearRegression(points: Point[]): { slopePerDay: number; intercept: number; t0: number } | null {
  if (points.length < 2) return null;
  const t0 = points[0].t;
  const xs = points.map((p) => (p.t - t0) / DAY);
  const ys = points.map((p) => p.value);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - mx) ** 2;
    sxy += (xs[i] - mx) * (ys[i] - my);
  }
  if (sxx === 0) return null;
  const slopePerDay = sxy / sxx;
  return { slopePerDay, intercept: my - slopePerDay * mx, t0 };
}

export const linearTrendPredictor: Predictor = {
  id: 'linear-trend',
  predict(history, { horizonDays }) {
    const pts = history.filter((p) => Number.isFinite(p.value) && p.value > 0).sort((a, b) => a.t - b.t);
    if (!eligibility(pts).ok) return null;
    const last = pts[pts.length - 1].t;
    const recent = pts.filter((p) => p.t >= last - WINDOW_DAYS * DAY);
    const used = eligibility(recent).ok ? recent : pts;
    const fit = linearRegression(used);
    if (!fit) return null;
    const at = (t: number) => Math.max(0, fit.intercept + fit.slopePerDay * ((t - fit.t0) / DAY));
    const projected: Point[] = [];
    const steps = Math.max(1, Math.round(horizonDays / 7));
    for (let i = 0; i <= steps; i++) {
      const t = last + ((horizonDays * DAY) / steps) * i;
      projected.push({ t, value: at(t) });
    }
    return {
      method: 'linear-trend',
      fitted: [used[0].t, last].map((t) => ({ t, value: at(t) })),
      projected,
      slopePerWeek: fit.slopePerDay * 7,
    };
  },
};

let activePredictor: Predictor = linearTrendPredictor;

export function getPredictor(): Predictor {
  return activePredictor;
}

export function setPredictor(p: Predictor) {
  activePredictor = p;
}

export const DEFAULT_HORIZON_DAYS = 56;

export function predictSeries(history: Point[], horizonDays = DEFAULT_HORIZON_DAYS) {
  const elig = eligibility(history);
  return { eligibility: elig, result: elig.ok ? getPredictor().predict(history, { horizonDays }) : null };
}
