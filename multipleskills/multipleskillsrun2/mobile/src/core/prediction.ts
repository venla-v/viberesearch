import type { Point } from './stats';

/**
 * Progress prediction (FR-28, FR-29, TR-6–TR-8).
 *
 * The method is a least-squares trend line through recent session values, projected
 * forward. It sits behind the `Predictor` interface so a better model can replace it
 * without touching the UI.
 */
export interface PredictionOptions {
  now: number;
  /** How far ahead to project, in days. */
  horizonDays?: number;
}

export type Prediction =
  | { available: false; reason: 'not-enough-sessions' | 'not-enough-time'; sessions: number; needSessions: number; spanDays: number; needDays: number }
  | {
      available: true;
      /** Change per week, in the unit of the input values. */
      slopePerWeek: number;
      /** Trend line over the history that was used. */
      fitted: Point[];
      /** Future values, starting at the last data point. */
      projected: Point[];
      sessionsUsed: number;
    };

export interface Predictor {
  predict(points: Point[], opts: PredictionOptions): Prediction;
}

const DAY = 86_400_000;
export const MIN_SESSIONS = 4;
export const MIN_SPAN_DAYS = 21;
/** Only the recent trend matters for a projection; older history would flatten it. */
export const LOOKBACK_DAYS = 180;

export function linearFit(points: Point[]): { slope: number; intercept: number } {
  const n = points.length;
  const mx = points.reduce((a, p) => a + p.t, 0) / n;
  const my = points.reduce((a, p) => a + p.value, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.t - mx) * (p.value - my);
    den += (p.t - mx) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  return { slope, intercept: my - slope * mx };
}

export const linearTrendPredictor: Predictor = {
  predict(all, { now, horizonDays = 56 }) {
    const points = all.filter((p) => p.t >= now - LOOKBACK_DAYS * DAY && p.t <= now).sort((a, b) => a.t - b.t);
    const spanDays = points.length ? (points[points.length - 1].t - points[0].t) / DAY : 0;
    const base = { sessions: points.length, needSessions: MIN_SESSIONS, spanDays: Math.floor(spanDays), needDays: MIN_SPAN_DAYS };
    if (points.length < MIN_SESSIONS) return { available: false, reason: 'not-enough-sessions', ...base };
    if (spanDays < MIN_SPAN_DAYS) return { available: false, reason: 'not-enough-time', ...base };

    const { slope, intercept } = linearFit(points);
    const at = (t: number) => Math.max(0, slope * t + intercept);
    const first = points[0].t;
    const last = points[points.length - 1].t;
    const projected: Point[] = [];
    for (let d = 0; d <= horizonDays; d += 7) projected.push({ t: last + d * DAY, value: at(last + d * DAY) });
    return {
      available: true,
      slopePerWeek: slope * 7 * DAY,
      fitted: [{ t: first, value: at(first) }, { t: last, value: at(last) }],
      projected,
      sessionsUsed: points.length,
    };
  },
};

/** The predictor the app uses. Swap this to change the method (TR-8). */
export const predictor: Predictor = linearTrendPredictor;
