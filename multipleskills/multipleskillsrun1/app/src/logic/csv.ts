import type { Workout } from './types';
import { finished } from './history';

const cell = (v: string | number | boolean) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(ws: Workout[], names: Record<string, string>): string {
  const rows = [['workout_id', 'started_at', 'ended_at', 'exercise', 'set', 'reps', 'weight_kg', 'completed']];
  for (const w of finished(ws))
    for (const e of w.exercises)
      e.sets.forEach((s, i) =>
        rows.push([w.id, new Date(w.startedAt).toISOString(), new Date(w.endedAt!).toISOString(),
          names[e.exerciseId] ?? e.exerciseId, String(i + 1), String(s.reps), String(s.weight), String(s.done)]));
  return rows.map((r) => r.map(cell).join(',')).join('\n');
}
