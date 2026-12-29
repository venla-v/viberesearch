import type { ExerciseSessionPoint, SeriesPoint } from './stats';

/**
 * Progress prediction (FR-28, FR-29, TR-6..TR-8).
 *
 * The UI only depends on the `Predictor` interface and `PredictionResult`, so the linear trend can be
 * swapped for a more advanced model later without UI changes (TR-8).
 */
export interface PredictionResult {
  /** The fitted trend over the history window, for drawing the trend line. */
  fitted: SeriesPoint[];
  /** Projected future values (weekly), starting at the last data point. */
  projected: SeriesPoint[];
  /** Uncertainty band (± one residual standard error) for the projected values. */
  lower: SeriesPoint[];
  upper: SeriesPoint[];
  /** Change per week according to the trend, kg. */
  changePerWeekKg: number;
  /** Number of sessions the estimate is based on. */
  sessions: number;
  method: string;
}

export interface PredictorOptions {
  now: number;
  horizonDays: number;
}

export interface Predictor {
  readonly method: string;
  predict(points: SeriesPoint[], options: PredictorOptions): PredictionResult | null;
}

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;

/** TR-7: minimum history before a prediction is shown. */
export const PREDICTION_MIN_SESSIONS = 4;
export const PREDICTION_MIN_SPAN_DAYS = 21;
/** Only recent history is used so the trend reflects the current phase of training. */
export const PREDICTION_WINDOW_DAYS = 180;
export const PREDICTION_HORIZON_DAYS = 56;

export type InsufficientReason = { sessions: number; spanDays: number };

export function hasEnoughData(points: SeriesPoint[], now: number): InsufficientReason | true {
  const recent = points.filter((p) => p.t >= now - PREDICTION_WINDOW_DAYS * DAY && p.t <= now);
  const spanDays = recent.length ? (recent[recent.length - 1]!.t - recent[0]!.t) / DAY : 0;
  if (recent.length >= PREDICTION_MIN_SESSIONS && spanDays >= PREDICTION_MIN_SPAN_DAYS) return true;
  return { sessions: recent.length, spanDays: Math.floor(spanDays) };
}

/** Ordinary least-squares trend line over recent sessions (TR-6). */
export const linearTrendPredictor: Predictor = {
  method: 'linear-trend',
  predict(points, { now, horizonDays }) {
    const sorted = [...points].sort((a, b) => a.t - b.t);
    if (hasEnoughData(sorted, now) !== true) return null;
    const recent = sorted.filter((p) => p.t >= now - PREDICTION_WINDOW_DAYS * DAY && p.t <= now);
    const t0 = recent[0]!.t;
    const xs = recent.map((p) => (p.t - t0) / DAY);
    const ys = recent.map((p) => p.value);
    const n = xs.length;
    const meanX = xs.reduce((a, b) => a + b, 0) / n;
    const meanY = ys.reduce((a, b) => a + b, 0) / n;
    let sxx = 0;
    let sxy = 0;
    for (let i = 0; i < n; i++) {
      sxx += (xs[i]! - meanX) ** 2;
      sxy += (xs[i]! - meanX) * (ys[i]! - meanY);
    }
    const slope = sxx === 0 ? 0 : sxy / sxx;
    const intercept = meanY - slope * meanX;
    const at = (t: number) => Math.max(0, intercept + slope * ((t - t0) / DAY));
    let sse = 0;
    for (let i = 0; i < n; i++) sse += (ys[i]! - (intercept + slope * xs[i]!)) ** 2;
    const se = n > 2 ? Math.sqrt(sse / (n - 2)) : 0;

    const last = recent[n - 1]!.t;
    const projected: SeriesPoint[] = [];
    for (let t = last; t <= last + horizonDays * DAY + 1; t += WEEK) projected.push({ t, value: at(t) });
    return {
      fitted: [
        { t: t0, value: at(t0) },
        { t: last, value: at(last) },
      ],
      projected,
      lower: projected.map((p) => ({ t: p.t, value: Math.max(0, p.value - se) })),
      upper: projected.map((p) => ({ t: p.t, value: p.value + se })),
      changePerWeekKg: slope * 7,
      sessions: n,
      method: this.method,
    };
  },
};

export interface ExercisePrediction {
  e1rm: PredictionResult | null;
  topSet: PredictionResult | null;
  /** Set when there isn't enough data yet; tells the user how much more is needed. */
  insufficient: InsufficientReason | null;
}

/** Predictions for both estimated 1RM and top-set weight of an exercise (FR-28). */
export function predictExercise(
  sessions: ExerciseSessionPoint[],
  now: number,
  predictor: Predictor = linearTrendPredictor,
  horizonDays = PREDICTION_HORIZON_DAYS,
): ExercisePrediction {
  const topSet = sessions.map((s) => ({ t: s.t, value: s.topSetKg }));
  const e1rm = sessions.filter((s) => s.e1rmKg !== null).map((s) => ({ t: s.t, value: s.e1rmKg as number }));
  const enough = hasEnoughData(topSet, now);
  return {
    topSet: predictor.predict(topSet, { now, horizonDays }),
    e1rm: predictor.predict(e1rm, { now, horizonDays }),
    insufficient: enough === true ? null : enough,
  };
}
