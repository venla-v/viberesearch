// Progress prediction (FR-28, TR-6..8). Replaceable: the UI only depends on `predict`'s signature.
export interface Point {
  t: number; // epoch ms
  v: number;
}

export interface Prediction {
  /** Trend line from the first data point to the end of the horizon. */
  line: Point[];
  /** Projected value at the end of the horizon. */
  end: Point;
  slopePerWeek: number;
}

const DAY = 86400000;
export const MIN_SESSIONS = 4;
export const MIN_SPAN_DAYS = 14;

/** TR-7: enough history for the trend to mean something. */
export const hasEnoughData = (points: Point[]) =>
  points.length >= MIN_SESSIONS && points[points.length - 1].t - points[0].t >= MIN_SPAN_DAYS * DAY;

/** Least-squares trend line projected `horizonDays` past the last point. Null when data is insufficient. */
export function predict(input: Point[], horizonDays = 28): Prediction | null {
  const points = [...input].sort((a, b) => a.t - b.t);
  if (!hasEnoughData(points)) return null;
  const t0 = points[0].t;
  const xs = points.map((p) => (p.t - t0) / DAY);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = points.reduce((a, p) => a + p.v, 0) / n;
  let sxy = 0, sxx = 0;
  xs.forEach((x, i) => { sxy += (x - mx) * (points[i].v - my); sxx += (x - mx) ** 2; });
  const slope = sxx === 0 ? 0 : sxy / sxx;
  const at = (t: number): Point => ({ t, v: Math.max(0, my + slope * ((t - t0) / DAY - mx)) });
  const end = at(points[n - 1].t + horizonDays * DAY);
  return { line: [at(t0), end], end, slopePerWeek: slope * 7 };
}
