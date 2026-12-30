import type { BodyweightEntry, Exercise, Session } from './types';

const cell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  // Quote when needed, and neutralise leading = + - @ so spreadsheets don't run it as a formula.
  const safe = /^[=+\-@]/.test(s) ? "'" + s : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const row = (values: unknown[]) => values.map(cell).join(',');

// One row per set (FR-34). Weights in kg regardless of the display setting.
export function workoutsCsv(sessions: Session[], exercises: Exercise[]): string {
  const name = (id: string) => exercises.find((e) => e.id === id)?.name ?? id;
  const lines = [row(['workout_id', 'workout', 'started', 'ended', 'exercise', 'set', 'reps', 'weight_kg', 'notes'])];
  for (const s of sessions) {
    if (s.deleted || !s.endedAt) continue;
    for (const e of s.exercises)
      e.sets.forEach((x, i) =>
        lines.push(row([s.id, s.name, new Date(s.startedAt).toISOString(), new Date(s.endedAt!).toISOString(), name(e.exerciseId), i + 1, x.reps, x.weight, s.notes])),
      );
  }
  return lines.join('\n') + '\n';
}

export function bodyweightCsv(entries: BodyweightEntry[]): string {
  return [row(['date', 'weight_kg']), ...entries.filter((b) => !b.deleted).map((b) => row([b.date, b.weight]))].join('\n') + '\n';
}
