import type { Data } from '../types';
import { BUILTIN_EXERCISES } from '../exercises';

const cell = (v: unknown) => {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** FR-34 / GDPR export: one row per logged set plus one per bodyweight entry. Weights in kg. */
export function toCsv(data: Data): string {
  const names = new Map([...BUILTIN_EXERCISES, ...data.exercises].map((e) => [e.id, e.name]));
  const rows: unknown[][] = [['type', 'date', 'workout', 'exercise', 'set', 'weight_kg', 'reps', 'completed', 'duration_min']];
  for (const s of data.sessions.filter((x) => !x.deleted).sort((a, b) => a.startedAt - b.startedAt)) {
    const mins = s.endedAt ? Math.round((s.endedAt - s.startedAt) / 60000) : '';
    for (const e of s.exercises) {
      e.sets.forEach((set, i) => rows.push(['set', new Date(s.startedAt).toISOString(), s.name, names.get(e.exerciseId) ?? e.exerciseId, i + 1, set.weight, set.reps, set.completed, mins]));
    }
  }
  for (const b of data.bodyweights.filter((x) => !x.deleted)) rows.push(['bodyweight', b.date, '', '', '', b.weight, '', '', '']);
  return rows.map((r) => r.map(cell).join(',')).join('\n') + '\n';
}
