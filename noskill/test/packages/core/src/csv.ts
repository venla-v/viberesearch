import { durationMinutes } from './stats';
import { displayWeight } from './units';
import type { BodyweightEntry, WeightUnit, WorkoutDetail } from './types';

/** RFC 4180 field escaping; also neutralises spreadsheet formula injection. */
export function csvField(value: unknown): string {
  if (value === null || value === undefined) return '';
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n';
}

function iso(ts: number | null): string {
  return ts === null ? '' : new Date(ts).toISOString();
}

/** FR-34: one row per set, with the workout and exercise it belongs to. */
export function workoutsToCsv(workouts: WorkoutDetail[], unit: WeightUnit): string {
  const rows: unknown[][] = [];
  for (const w of [...workouts].sort((a, b) => a.startedAt - b.startedAt)) {
    for (const e of w.exercises) {
      for (const s of e.sets) {
        rows.push([
          w.id,
          w.name,
          iso(w.startedAt),
          iso(w.endedAt),
          durationMinutes(w),
          w.notes,
          e.position + 1,
          e.exercise.name,
          e.exercise.muscleGroup,
          e.notes,
          s.position + 1,
          s.reps,
          displayWeight(s.weightKg, unit),
          unit,
          s.completed ? 'yes' : 'no',
        ]);
      }
    }
  }
  return toCsv(
    [
      'workout_id',
      'workout_name',
      'started_at',
      'ended_at',
      'duration_min',
      'workout_notes',
      'exercise_order',
      'exercise',
      'muscle_group',
      'exercise_notes',
      'set_number',
      'reps',
      'weight',
      'unit',
      'completed',
    ],
    rows,
  );
}

export function bodyweightsToCsv(entries: BodyweightEntry[], unit: WeightUnit): string {
  return toCsv(
    ['date', 'weight', 'unit'],
    [...entries].sort((a, b) => a.date.localeCompare(b.date)).map((e) => [e.date, displayWeight(e.weightKg, unit), unit]),
  );
}
