import { durationMs } from './workout';
import { finished } from './history';
import { estimateOneRepMax } from './oneRepMax';
import { toDateKey } from './stats';
import type { BodyweightEntry, Exercise, Workout } from './types';

/** RFC 4180 field quoting; also neutralises spreadsheet formula injection. */
export function csvField(v: unknown): string {
  if (v == null) return '';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const row = (fields: unknown[]) => fields.map(csvField).join(',');

/** FR-34: one row per set. Weights in kilograms, with the date and duration of the workout. */
export function workoutsToCsv(workouts: Workout[], exerciseName: (id: string) => Exercise | undefined): string {
  const lines = [row(['workout_id', 'workout_name', 'date', 'start_time', 'end_time', 'duration_min', 'workout_note',
    'exercise', 'muscle_group', 'exercise_note', 'set_number', 'reps', 'weight_kg', 'estimated_1rm_kg', 'completed'])];
  for (const w of finished(workouts).reverse()) {
    for (const e of w.exercises) {
      const ex = exerciseName(e.exerciseId);
      e.sets.forEach((s, i) => {
        const e1 = estimateOneRepMax(s.weightKg, s.reps);
        lines.push(row([w.id, w.name, toDateKey(w.startedAt), new Date(w.startedAt).toISOString(),
          w.endedAt ? new Date(w.endedAt).toISOString() : '', Math.round(durationMs(w) / 60000), w.note,
          ex?.name ?? e.exerciseId, ex?.muscleGroup, e.note, i + 1, s.reps, s.weightKg,
          e1 == null ? '' : Math.round(e1 * 10) / 10, s.completed ? 'yes' : 'no']));
      });
    }
  }
  return lines.join('\r\n') + '\r\n';
}

export function bodyweightToCsv(entries: BodyweightEntry[]): string {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  return [row(['date', 'weight_kg']), ...sorted.map((e) => row([e.date, e.weightKg]))].join('\r\n') + '\r\n';
}
