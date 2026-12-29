import { findExercise } from './exerciseLibrary';
import { finishedSessions } from './history';
import { toDisplay } from './units';
import type { DataState, WeightUnit } from './types';

/** RFC 4180 field escaping. Also neutralises spreadsheet formula injection (=, +, -, @ prefixes). */
export function csvField(value: string | number | boolean | undefined | null): string {
  if (value === undefined || value === null) return '';
  let s = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number | boolean | undefined | null)[][]): string {
  return rows.map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n';
}

function iso(t: number | undefined): string {
  return t === undefined ? '' : new Date(t).toISOString();
}

/** FR-34: one row per logged set. */
export function workoutsCsv(data: DataState, unit: WeightUnit): string {
  const rows: (string | number | boolean | undefined)[][] = [
    [
      'workout_id',
      'workout_name',
      'started_at',
      'ended_at',
      'duration_min',
      'workout_notes',
      'exercise',
      'muscle_group',
      'exercise_notes',
      'set_number',
      'reps',
      `weight_${unit}`,
      'completed',
    ],
  ];
  const sessions = finishedSessions(data.sessions).slice().reverse();
  for (const s of sessions) {
    const duration = s.endedAt ? Math.round((s.endedAt - s.startedAt) / 60000) : undefined;
    for (const e of s.exercises) {
      const ex = findExercise(data.exercises, e.exerciseId);
      e.sets.forEach((set, i) => {
        rows.push([
          s.id,
          s.name,
          iso(s.startedAt),
          iso(s.endedAt),
          duration,
          s.notes,
          ex?.name ?? e.exerciseId,
          ex?.muscleGroup,
          e.notes,
          i + 1,
          set.reps,
          toDisplay(set.weightKg, unit),
          set.completed,
        ]);
      });
    }
  }
  return toCsv(rows);
}

export function bodyweightCsv(data: DataState, unit: WeightUnit): string {
  const entries = Object.values(data.bodyweights)
    .filter((b) => !b.deleted)
    .sort((a, b) => a.date.localeCompare(b.date));
  return toCsv([['date', `weight_${unit}`], ...entries.map((b) => [b.date, toDisplay(b.weightKg, unit)])]);
}

/** Full machine-readable export (GDPR data portability, NFR-24). */
export function fullJsonExport(data: DataState, exportedAt: number): string {
  const strip = <T extends object>(m: Record<string, T>) =>
    Object.values(m).filter((r) => !(r as { deleted?: boolean }).deleted);
  return JSON.stringify(
    {
      format: 'gymlog-export',
      version: 1,
      exportedAt: new Date(exportedAt).toISOString(),
      weightsIn: 'kg',
      customExercises: strip(data.exercises),
      templates: strip(data.templates),
      workouts: strip(data.sessions),
      bodyweight: strip(data.bodyweights),
      settings: strip(data.settings),
    },
    null,
    2,
  );
}
