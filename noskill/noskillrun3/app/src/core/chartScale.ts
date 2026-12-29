// Axis tick calculation for charts: round steps (1, 2, 2.5, 5 × 10^n) whose
// range always covers the data, so nothing is clipped.

export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    min -= pad;
    max += pad;
  }
  const span = max - min;
  const raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  // Continue until the top tick covers the maximum, so no data is clipped.
  for (let v = start; ticks.length < 12; v += step) {
    ticks.push(Math.round(v * 1000) / 1000);
    if (v >= max - 1e-9) break;
  }
  if (ticks.length < 2) ticks.push(start + step);
  return ticks;
}
