/** Data export (FR-34, NFR-24): one CSV row per logged set, plus bodyweight rows. */
import { finishedWorkouts } from './history';
import { estimateOneRepMax } from './oneRepMax';
import { kgToUnit } from './units';
import type { BodyweightEntry, Exercise, WeightUnit, WorkoutSession } from './types';

export function csvEscape(v: string | number | boolean | null | undefined): string {
  const s = v == null ? '' : String(v);
  // Quote when needed; also neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function row(values: (string | number | boolean | null | undefined)[]): string {
  return values.map(csvEscape).join(',');
}

const round = (n: number) => Math.round(n * 100) / 100;

export function workoutsToCsv(
  workouts: WorkoutSession[],
  exercises: Map<string, Exercise>,
  unit: WeightUnit,
): string {
  const lines = [
    row([
      'workout_id',
      'workout_name',
      'started_at',
      'ended_at',
      'duration_min',
      'exercise',
      'muscle_group',
      'set_number',
      'reps',
      `weight_${unit}`,
      `estimated_1rm_${unit}`,
      'completed',
      'exercise_note',
      'workout_note',
    ]),
  ];
  for (const w of finishedWorkouts(workouts).reverse()) {
    const dur = w.endedAt ? Math.round((w.endedAt - w.startedAt) / 60000) : '';
    for (const e of w.exercises) {
      const ex = exercises.get(e.exerciseId);
      e.sets.forEach((s, i) => {
        lines.push(
          row([
            w.id,
            w.name,
            new Date(w.startedAt).toISOString(),
            w.endedAt ? new Date(w.endedAt).toISOString() : '',
            dur,
            ex?.name ?? e.exerciseId,
            ex?.muscleGroup ?? '',
            i + 1,
            s.reps,
            round(kgToUnit(s.weightKg, unit)),
            round(kgToUnit(estimateOneRepMax(s.weightKg, s.reps), unit)),
            s.completed,
            e.note ?? '',
            w.note ?? '',
          ]),
        );
      });
    }
  }
  return lines.join('\n') + '\n';
}

export function bodyweightToCsv(entries: BodyweightEntry[], unit: WeightUnit): string {
  const lines = [row(['date', `bodyweight_${unit}`])];
  for (const e of entries.filter((x) => !x.deletedAt).sort((a, b) => a.date.localeCompare(b.date))) {
    lines.push(row([e.date, round(kgToUnit(e.weightKg, unit))]));
  }
  return lines.join('\n') + '\n';
}
