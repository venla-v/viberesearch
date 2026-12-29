import { finishedWorkouts } from './history';
import { estimate1RM } from './oneRM';
import { kgToUnit, roundForDisplay } from './units';
import type { BodyweightEntry, Exercise, WeightUnit, Workout } from './types';

/** RFC 4180 field escaping. Also neutralises spreadsheet formula injection. */
export function csvField(v: unknown): string {
  if (v == null) return '';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n';
}

function iso(t: number | null | undefined): string {
  return t == null ? '' : new Date(t).toISOString();
}

/** FR-34: one row per set. */
export function workoutsToCsv(workouts: Workout[], exercises: Exercise[], unit: WeightUnit): string {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const rows: unknown[][] = [
    [
      'workout_id',
      'workout_name',
      'started_at',
      'ended_at',
      'duration_min',
      'workout_note',
      'exercise',
      'muscle_group',
      'exercise_note',
      'set_number',
      'reps',
      `weight_${unit}`,
      'completed',
      `estimated_1rm_${unit}`,
    ],
  ];
  for (const w of finishedWorkouts(workouts).reverse()) {
    const dur = w.durationSec != null ? roundForDisplay(w.durationSec / 60) : '';
    if (w.exercises.length === 0) {
      rows.push([w.id, w.name, iso(w.startedAt), iso(w.endedAt), dur, w.note ?? '', '', '', '', '', '', '', '', '']);
    }
    for (const e of w.exercises) {
      const ex = byId.get(e.exerciseId);
      e.sets.forEach((s, i) => {
        const e1 = estimate1RM(s.weight, s.reps);
        rows.push([
          w.id,
          w.name,
          iso(w.startedAt),
          iso(w.endedAt),
          dur,
          w.note ?? '',
          ex?.name ?? e.exerciseId,
          ex?.muscleGroup ?? '',
          e.note ?? '',
          i + 1,
          s.reps ?? '',
          s.weight != null ? roundForDisplay(kgToUnit(s.weight, unit), 2) : '',
          s.completed ? 'yes' : 'no',
          e1 != null ? roundForDisplay(kgToUnit(e1, unit), 1) : '',
        ]);
      });
    }
  }
  return toCsv(rows);
}

export function bodyweightToCsv(entries: BodyweightEntry[], unit: WeightUnit): string {
  const rows: unknown[][] = [['date', `weight_${unit}`]];
  entries
    .filter((e) => !e.deletedAt)
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach((e) => rows.push([e.date, roundForDisplay(kgToUnit(e.weight, unit), 2)]));
  return toCsv(rows);
}
