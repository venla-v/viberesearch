import { AppData } from './types';
import { finishedSessions } from './history';
import { formatWeight } from './units';

const cell = (v: unknown) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const row = (vals: unknown[]) => vals.map(cell).join(',');

/** FR-34: one row per logged set, plus bodyweight entries. Weights in the user's unit. */
export function exportCsv(data: AppData): string {
  const unit = data.settings.unit;
  const names = new Map(data.exercises.map(e => [e.id, e.name]));
  const lines = [row(['type', 'date', 'workout_start', 'workout_end', 'exercise', 'set', 'reps', `weight_${unit}`, 'completed', 'note'])];
  for (const s of [...finishedSessions(data.sessions)].reverse()) {
    s.exercises.forEach(e => e.sets.forEach((x, i) => lines.push(row([
      'set', new Date(s.startedAt).toISOString().slice(0, 10), new Date(s.startedAt).toISOString(),
      new Date(s.endedAt!).toISOString(), names.get(e.exerciseId) ?? e.exerciseId, i + 1, x.reps,
      formatWeight(x.weightKg, unit), x.completed, e.note ?? s.note ?? '',
    ]))));
  }
  for (const b of data.bodyweights.filter(b => !b.deleted)) {
    lines.push(row(['bodyweight', b.date, '', '', '', '', '', formatWeight(b.weightKg, unit), '', '']));
  }
  return lines.join('\n');
}
