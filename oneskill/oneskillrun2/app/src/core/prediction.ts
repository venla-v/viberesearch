import { exerciseHistory } from './history';
import type { ID, WorkoutSession } from './types';

/**
 * Progress prediction (FR-28, FR-29, TR-6..TR-8).
 *
 * The UI only depends on `PredictionModel` and `predictExercise`; swap `defaultModel`
 * for a more advanced model later without touching screens (TR-8).
 */

export interface Point {
  t: number;
  value: number;
}

export interface ProjectedPoint extends Point {
  /** Lower/upper bound of the uncertainty band (± one residual standard deviation). */
  low: number;
  high: number;
}

export interface Prediction {
  model: string;
  /** Projection from the last data point to the horizon. First point is at the last observed date. */
  points: ProjectedPoint[];
  /** Fitted change per week, in kg. */
  slopePerWeekKg: number;
  /** Fitted (trend) value at the last observed date. */
  currentTrendKg: number;
}

export interface PredictionModel {
  name: string;
  predict(history: Point[], opts: { horizonDays: number; stepDays: number }): Prediction | null;
}

/** TR-7: minimum history before a prediction is shown. */
export const MIN_SESSIONS = 4;
export const MIN_SPAN_DAYS = 14;
/** Only recent history is fitted so old plateaus don't dominate. */
export const FIT_WINDOW_DAYS = 120;
export const DEFAULT_HORIZON_DAYS = 56;

const DAY = 24 * 60 * 60 * 1000;

export interface Eligibility {
  ok: boolean;
  sessions: number;
  spanDays: number;
}

export function eligibility(history: Point[]): Eligibility {
  const valid = history.filter((p) => p.value > 0);
  if (valid.length === 0) return { ok: false, sessions: 0, spanDays: 0 };
  const ts = valid.map((p) => p.t);
  const spanDays = (Math.max(...ts) - Math.min(...ts)) / DAY;
  return { ok: valid.length >= MIN_SESSIONS && spanDays >= MIN_SPAN_DAYS, sessions: valid.length, spanDays };
}

export interface LinearFit {
  slope: number; // value per ms
  intercept: number;
  residualStd: number;
}

/** Ordinary least squares fit of value against time. */
export function linearFit(points: Point[]): LinearFit | null {
  const n = points.length;
  if (n < 2) return null;
  const t0 = points[0].t;
  const xs = points.map((p) => (p.t - t0) / DAY);
  const ys = points.map((p) => p.value);
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - mx) ** 2;
    sxy += (xs[i] - mx) * (ys[i] - my);
  }
  if (sxx === 0) return null;
  const slopeDay = sxy / sxx;
  const interceptX0 = my - slopeDay * mx;
  let sse = 0;
  for (let i = 0; i < n; i++) sse += (ys[i] - (interceptX0 + slopeDay * xs[i])) ** 2;
  const residualStd = n > 2 ? Math.sqrt(sse / (n - 2)) : 0;
  // Convert to absolute-time form: value = intercept + slope * t
  const slope = slopeDay / DAY;
  return { slope, intercept: interceptX0 - slope * t0, residualStd };
}

/** TR-6: simple, explainable linear trend line. */
export const linearTrendModel: PredictionModel = {
  name: 'linear-trend',
  predict(history, { horizonDays, stepDays }) {
    const sorted = history.filter((p) => p.value > 0).sort((a, b) => a.t - b.t);
    if (!eligibility(sorted).ok) return null;
    const last = sorted[sorted.length - 1].t;
    let window = sorted.filter((p) => p.t >= last - FIT_WINDOW_DAYS * DAY);
    if (!eligibility(window).ok) window = sorted;
    const fit = linearFit(window);
    if (!fit) return null;
    const points: ProjectedPoint[] = [];
    for (let d = 0; d <= horizonDays; d += stepDays) {
      const t = last + d * DAY;
      const value = Math.max(0, fit.intercept + fit.slope * t);
      // Uncertainty grows with distance from the data.
      const spread = fit.residualStd * (1 + d / Math.max(horizonDays, 1));
      points.push({ t, value, low: Math.max(0, value - spread), high: value + spread });
    }
    return {
      model: 'linear-trend',
      points,
      slopePerWeekKg: fit.slope * 7 * DAY,
      currentTrendKg: Math.max(0, fit.intercept + fit.slope * last),
    };
  },
};

export const defaultModel: PredictionModel = linearTrendModel;

export interface ExercisePrediction {
  eligibility: Eligibility;
  topSet: Prediction | null;
  e1rm: Prediction | null;
  history: { t: number; topSetKg: number; e1rmKg: number }[];
}

/** Predictions for both top-set weight and estimated 1RM of one exercise (FR-28). */
export function predictExercise(
  sessions: Record<ID, WorkoutSession> | WorkoutSession[],
  exerciseId: ID,
  opts: { horizonDays?: number; stepDays?: number; model?: PredictionModel } = {},
): ExercisePrediction {
  const history = exerciseHistory(sessions, exerciseId)
    .filter((h) => h.topSetWeightKg > 0)
    .map((h) => ({ t: h.date, topSetKg: h.topSetWeightKg, e1rmKg: h.bestE1rmKg }))
    .sort((a, b) => a.t - b.t);
  const model = opts.model ?? defaultModel;
  const o = { horizonDays: opts.horizonDays ?? DEFAULT_HORIZON_DAYS, stepDays: opts.stepDays ?? 7 };
  const top = history.map((h) => ({ t: h.t, value: h.topSetKg }));
  const e1 = history.map((h) => ({ t: h.t, value: h.e1rmKg }));
  return {
    eligibility: eligibility(top),
    topSet: model.predict(top, o),
    e1rm: model.predict(e1, o),
    history,
  };
}
