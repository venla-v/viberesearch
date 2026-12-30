import type { Workout, WSet } from './types';

export const finished = (ws: Workout[]) =>
  ws.filter((w) => !w.deleted && w.endedAt).sort((a, b) => a.startedAt - b.startedAt);

/** Sets from the most recent finished workout that contains the exercise. */
export function lastPerformance(ws: Workout[], exerciseId: string): WSet[] | null {
  const list = finished(ws);
  for (let i = list.length - 1; i >= 0; i--) {
    const ex = list[i].exercises.find((e) => e.exerciseId === exerciseId && e.sets.length);
    if (ex) return ex.sets;
  }
  return null;
}
