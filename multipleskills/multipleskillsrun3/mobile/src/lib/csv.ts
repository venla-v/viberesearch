// FR-34 / NFR-24: export all personal data as CSV.
import type { BodyweightEntry, Exercise, Unit, Workout } from './types';
import { finishedWorkouts } from './history';
import { formatWeight } from './units';

const cell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const row = (cols: unknown[]) => cols.map(cell).join(',');
const iso = (t?: number) => (t == null ? '' : new Date(t).toISOString());

export function exportCsv(workouts: Workout[], bodyweights: BodyweightEntry[], exerciseById: (id: string) => Exercise | undefined, unit: Unit): string {
  const lines = [row(['type', 'date', 'start', 'end', 'duration_min', 'template', 'exercise', 'set', 'reps', 'weight', 'unit', 'note'])];
  for (const w of finishedWorkouts(workouts).reverse()) {
    const base = ['workout', iso(w.startedAt).slice(0, 10), iso(w.startedAt), iso(w.endedAt), Math.round((w.endedAt! - w.startedAt) / 60000), w.templateName ?? ''];
    for (const e of w.exercises) {
      e.sets.forEach((s, i) => {
        lines.push(row([...base, exerciseById(e.exerciseId)?.name ?? e.exerciseId, i + 1, s.reps, formatWeight(s.weight, unit), unit, i === 0 ? [w.note, e.note].filter(Boolean).join(' / ') : '']));
      });
    }
  }
  for (const b of bodyweights.filter((x) => !x.deleted).sort((a, c) => a.date.localeCompare(c.date))) {
    lines.push(row(['bodyweight', b.date, '', '', '', '', '', '', '', formatWeight(b.weight, unit), unit, '']));
  }
  return lines.join('\n') + '\n';
}
