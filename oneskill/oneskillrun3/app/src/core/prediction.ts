/**
 * Progress prediction (FR-28, FR-29, TR-6..TR-8).
 *
 * The first version fits an ordinary least-squares trend line to recent per-session
 * values (estimated 1RM and top-set weight) and extends it into the future. The UI only
 * depends on the `Predictor` interface, so a more advanced model can replace
 * `linearTrendPredictor` without UI changes (TR-8).
 */
import type { ProgressPoint, Point } from './stats';

const DAY = 86400000;

export interface PredictionRequirements {
  /** Minimum number of sessions with the exercise in the fitting window. */
  minSessions: number;
  /** Minimum days between the first and last of those sessions. */
  minSpanDays: number;
  /** Only sessions this recent are used, so the trend reflects current training. */
  windowDays: number;
}

export const DEFAULT_REQUIREMENTS: PredictionRequirements = {
  minSessions: 4,
  minSpanDays: 14,
  windowDays: 120,
};

export interface SeriesPrediction {
  /** Fitted trend over the history used, at its first and last session. */
  fitted: Point[];
  /** Projection from the last session to the horizon (first point = last fitted point). */
  projected: Point[];
  /** Value predicted at the horizon. */
  valueAtHorizon: number;
  /** Change per week according to the trend. */
  slopePerWeek: number;
}

export type PredictionResult =
  | {
      ok: true;
      horizonDays: number;
      sessionsUsed: number;
      e1rm: SeriesPrediction;
      topSet: SeriesPrediction;
    }
  | {
      ok: false;
      reason: 'not-enough-sessions' | 'not-enough-span';
      sessionsUsed: number;
      required: PredictionRequirements;
    };

export interface Predictor {
  id: string;
  predict(points: ProgressPoint[], now: number, horizonDays: number): PredictionResult;
}

export interface LinearFit {
  slope: number; // per ms
  intercept: number;
}

/** Ordinary least squares of y on x. Returns slope 0 when all x are equal. */
export function linearRegression(points: Point[]): LinearFit {
  const n = points.length;
  if (n === 0) return { slope: 0, intercept: 0 };
  const mx = points.reduce((s, p) => s + p.t, 0) / n;
  const my = points.reduce((s, p) => s + p.value, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (const p of points) {
    sxy += (p.t - mx) * (p.value - my);
    sxx += (p.t - mx) ** 2;
  }
  const slope = sxx === 0 ? 0 : sxy / sxx;
  return { slope, intercept: my - slope * mx };
}

function project(points: Point[], horizonEnd: number): SeriesPrediction {
  const fit = linearRegression(points);
  const at = (t: number) => Math.max(0, fit.intercept + fit.slope * t);
  const first = points[0].t;
  const last = points[points.length - 1].t;
  const steps = 4;
  const projected: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = last + ((horizonEnd - last) * i) / steps;
    projected.push({ t, value: at(t) });
  }
  return {
    fitted: [
      { t: first, value: at(first) },
      { t: last, value: at(last) },
    ],
    projected,
    valueAtHorizon: at(horizonEnd),
    slopePerWeek: fit.slope * 7 * DAY,
  };
}

export function createLinearTrendPredictor(req: PredictionRequirements = DEFAULT_REQUIREMENTS): Predictor {
  return {
    id: 'linear-trend-v1',
    predict(points, now, horizonDays) {
      const windowStart = now - req.windowDays * DAY;
      const used = points.filter((p) => p.t >= windowStart && p.t <= now).sort((a, b) => a.t - b.t);
      if (used.length < req.minSessions) {
        return { ok: false, reason: 'not-enough-sessions', sessionsUsed: used.length, required: req };
      }
      const span = (used[used.length - 1].t - used[0].t) / DAY;
      if (span < req.minSpanDays) {
        return { ok: false, reason: 'not-enough-span', sessionsUsed: used.length, required: req };
      }
      const horizonEnd = now + horizonDays * DAY;
      return {
        ok: true,
        horizonDays,
        sessionsUsed: used.length,
        e1rm: project(
          used.map((p) => ({ t: p.t, value: p.e1rmKg })),
          horizonEnd,
        ),
        topSet: project(
          used.map((p) => ({ t: p.t, value: p.topSetKg })),
          horizonEnd,
        ),
      };
    },
  };
}

/** The predictor the app uses. Swap here to change the model (NFR-33, TR-8). */
export const defaultPredictor: Predictor = createLinearTrendPredictor();
