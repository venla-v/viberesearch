import { finishedSessions } from './history';
import { estimateOneRepMax } from './oneRepMax';
import { kgToUnit, roundTo } from './units';
import type { BodyweightEntry, Exercise, WeightUnit, WorkoutSession } from './types';
import { toLocalDateString } from './stats';

/** RFC 4180 field escaping; also neutralises spreadsheet formula injection. */
export function csvField(value: unknown): string {
  if (value == null) return '';
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n';
}

function iso(t: number | undefined): string {
  return t == null ? '' : new Date(t).toISOString();
}

/** One row per logged set (FR-34). Weights are written in the user's unit. */
export function workoutsToCsv(sessions: WorkoutSession[], exercises: Exercise[], unit: WeightUnit): string {
  const names = new Map(exercises.map((e) => [e.id, e.name]));
  const rows: unknown[][] = [
    [
      'workout_id',
      'date',
      'workout_name',
      'started_at',
      'ended_at',
      'duration_min',
      'exercise',
      'set_number',
      'reps',
      `weight_${unit}`,
      'completed',
      `estimated_1rm_${unit}`,
      'workout_note',
      'exercise_note',
    ],
  ];
  for (const s of [...finishedSessions(sessions)].reverse()) {
    const duration = Math.round(((s.endedAt ?? s.startedAt) - s.startedAt) / 60000);
    for (const e of s.exercises) {
      e.sets.forEach((set, i) => {
        const e1 = estimateOneRepMax(set.weightKg, set.reps);
        rows.push([
          s.id,
          toLocalDateString(s.startedAt),
          s.name,
          iso(s.startedAt),
          iso(s.endedAt),
          duration,
          names.get(e.exerciseId) ?? e.exerciseId,
          i + 1,
          set.reps,
          set.weightKg == null ? null : roundTo(kgToUnit(set.weightKg, unit), 2),
          set.completed ? 'yes' : 'no',
          e1 == null ? null : roundTo(kgToUnit(e1, unit), 1),
          s.note,
          e.note,
        ]);
      });
    }
  }
  return toCsv(rows);
}

export function bodyweightToCsv(entries: BodyweightEntry[], unit: WeightUnit): string {
  const rows: unknown[][] = [['date', `weight_${unit}`]];
  for (const e of entries.filter((x) => !x.deleted).sort((a, b) => a.date.localeCompare(b.date))) {
    rows.push([e.date, roundTo(kgToUnit(e.weightKg, unit), 2)]);
  }
  return toCsv(rows);
}
