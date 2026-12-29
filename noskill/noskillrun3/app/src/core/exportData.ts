// Data export (FR-34, NFR-24): CSV for spreadsheets and JSON for a full copy.

import { toDateKey } from './dates';
import { findExercise } from './exerciseLibrary';
import { sortedHistory } from './history';
import { kgToUnit, roundTo } from './units';
import type { AppData, WeightUnit } from './types';

export function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return '';
  const s = String(value);
  // Neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function row(values: unknown[]): string {
  return values.map(csvEscape).join(',');
}

function isoTime(t: number | null): string {
  return t === null ? '' : new Date(t).toISOString();
}

/** One row per logged set. */
export function workoutsToCsv(d: AppData, unit: WeightUnit): string {
  const lines = [
    row([
      'workout_id',
      'workout_name',
      'date',
      'started_at',
      'ended_at',
      'duration_min',
      'exercise',
      'muscle_group',
      'set_number',
      'reps',
      `weight_${unit}`,
      'completed',
      'exercise_note',
      'workout_note',
    ]),
  ];
  for (const w of sortedHistory(d.workouts).reverse()) {
    const duration = w.endedAt !== null ? Math.round((w.endedAt - w.startedAt) / 60000) : '';
    for (const e of w.exercises) {
      const ex = findExercise(d.exercises, e.exerciseId);
      e.sets.forEach((s, i) => {
        lines.push(
          row([
            w.id,
            w.name,
            toDateKey(w.startedAt),
            isoTime(w.startedAt),
            isoTime(w.endedAt),
            duration,
            ex?.name ?? 'Unknown exercise',
            ex?.muscleGroup ?? '',
            i + 1,
            s.reps ?? '',
            s.weight === null ? '' : roundTo(kgToUnit(s.weight, unit), 2),
            s.completed ? 'yes' : 'no',
            e.note ?? '',
            w.note ?? '',
          ]),
        );
      });
    }
  }
  return lines.join('\n') + '\n';
}

export function bodyweightToCsv(d: AppData, unit: WeightUnit): string {
  const lines = [row(['date', `weight_${unit}`])];
  for (const e of Object.values(d.bodyweight).sort((a, b) => a.date.localeCompare(b.date))) {
    lines.push(row([e.date, roundTo(kgToUnit(e.weight, unit), 2)]));
  }
  return lines.join('\n') + '\n';
}

export function toJsonExport(d: AppData, exportedAt: number): string {
  return JSON.stringify(
    {
      format: 'gym-workout-app-export',
      version: 1,
      exportedAt: new Date(exportedAt).toISOString(),
      weightUnitStored: 'kg',
      settings: d.settings,
      customExercises: Object.values(d.exercises),
      templates: Object.values(d.templates),
      workouts: sortedHistory(d.workouts),
      bodyweight: Object.values(d.bodyweight),
    },
    null,
    2,
  );
}
