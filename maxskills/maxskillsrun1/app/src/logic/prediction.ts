import type { Point } from './stats';

// TR-7: show a prediction only with enough history to be meaningful.
export const MIN_SESSIONS = 4;
export const MIN_DAYS = 14;
const FIT_WINDOW_DAYS = 120; // recent trend only; old plateaus shouldn't flatten the line
const DAY = 86400000;

export type Prediction = { perWeek: number; projected: Point[] };

/**
 * TR-6: least-squares straight line through recent points, extended `horizonDays` past the last point.
 * TR-8: callers only see {perWeek, projected}, so a better model can replace this function unchanged.
 */
export function predictTrend(points: Point[], horizonDays: number): Prediction | null {
  const sorted = [...points].sort((a, b) => a.t - b.t);
  const last = sorted.at(-1);
  if (!last) return null;
  const pts = sorted.filter((p) => p.t >= last.t - FIT_WINDOW_DAYS * DAY);
  if (pts.length < MIN_SESSIONS || (last.t - pts[0].t) / DAY < MIN_DAYS) return null;

  const xs = pts.map((p) => (p.t - pts[0].t) / DAY);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = pts.reduce((a, p) => a + p.value, 0) / pts.length;
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  const slope = xs.reduce((a, x, i) => a + (x - mx) * (pts[i].value - my), 0) / sxx;
  const at = (days: number) => my + slope * (days - mx);
  const lastX = xs.at(-1)!;
  return {
    perWeek: slope * 7,
    projected: [
      { t: last.t, value: at(lastX) },
      { t: last.t + horizonDays * DAY, value: at(lastX + horizonDays) },
    ],
  };
}
