import { finished } from './history';
import type { Session } from './types';

export const DAY = 86_400_000;

// Epley formula. One rep is the 1RM itself; zero reps carry no information.
export function estimate1RM(weight: number, reps: number): number {
  if (reps <= 0 || weight <= 0) return 0;
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

export type ProgressPoint = { t: number; topSet: number; e1rm: number };

// One point per finished session of the exercise, oldest first (FR-27).
export function progressPoints(sessions: Session[], exerciseId: string): ProgressPoint[] {
  const points: ProgressPoint[] = [];
  for (const s of finished(sessions)) {
    const sets = s.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets).filter((x) => x.reps > 0);
    if (!sets.length) continue;
    points.push({
      t: s.startedAt,
      topSet: Math.max(...sets.map((x) => x.weight)),
      e1rm: Math.max(...sets.map((x) => estimate1RM(x.weight, x.reps))),
    });
  }
  return points.reverse();
}

export type Point = { t: number; v: number };
export type Prediction = { fitted: Point[]; future: Point[]; perWeek: number };

// TR-8: the screen only depends on this signature, so a better model can replace linearTrend later.
export type Predictor = (history: Point[], horizonDays: number) => Prediction | null;

// TR-7: below this much history a trend is noise, so nothing is shown (FR-29).
export const MIN_SESSIONS = 4;
export const MIN_SPAN_DAYS = 21;

export const hasEnoughData = (h: Point[]) =>
  h.length >= MIN_SESSIONS && (h[h.length - 1].t - h[0].t) / DAY >= MIN_SPAN_DAYS;

// Least-squares trend line (TR-6), projected forward in weekly steps.
export const linearTrend: Predictor = (history, horizonDays) => {
  if (!hasEnoughData(history)) return null;
  const t0 = history[0].t;
  const xs = history.map((p) => (p.t - t0) / DAY);
  const ys = history.map((p) => p.v);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  const slope = sxx === 0 ? 0 : xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx;
  const at = (day: number) => Math.max(0, my + slope * (day - mx));
  const last = xs[n - 1];
  const future: Point[] = [];
  for (let d = 0; d <= horizonDays; d += 7) future.push({ t: t0 + (last + d) * DAY, v: at(last + d) });
  return { fitted: xs.map((x) => ({ t: t0 + x * DAY, v: at(x) })), future, perWeek: slope * 7 };
};

export function personalBests(sessions: Session[], exerciseId: string, excludeSessionId?: string) {
  let weight = 0;
  let e1rm = 0;
  for (const s of finished(sessions)) {
    if (s.id === excludeSessionId) continue;
    for (const e of s.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const x of e.sets) {
        weight = Math.max(weight, x.weight);
        e1rm = Math.max(e1rm, estimate1RM(x.weight, x.reps));
      }
    }
  }
  return { weight, e1rm };
}
