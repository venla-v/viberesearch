import { estimate1RM } from './oneRm';
import { liveSessions } from './history';
import type { BodyweightEntry, Exercise, Session, Unit } from './types';
import { kgToUnit, round } from './units';
import { timeToDateKey } from './stats';

export function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  // Quote when needed; prefix formula-like values to avoid spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
  return /[",\n\r;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

function isoLocal(t: number): string {
  const d = new Date(t);
  return `${timeToDateKey(t)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** FR-34: one row per logged set. */
export function sessionsToCsv(
  sessions: Record<string, Session> | Session[],
  exerciseName: (id: string) => string,
  unit: Unit,
): string {
  const rows: unknown[][] = [
    ['workout_id', 'workout', 'started', 'ended', 'duration_min', 'exercise', 'set', 'reps', `weight_${unit}`, 'completed', `estimated_1rm_${unit}`, 'note'],
  ];
  for (const s of liveSessions(sessions).reverse()) {
    const dur = Math.round((s.endedAt - s.startedAt) / 60000);
    for (const e of s.exercises) {
      e.sets.forEach((set, i) => {
        const e1 = estimate1RM(set.weightKg ?? 0, set.reps ?? 0);
        rows.push([
          s.id,
          s.name,
          isoLocal(s.startedAt),
          isoLocal(s.endedAt),
          dur,
          exerciseName(e.exerciseId),
          i + 1,
          set.reps ?? '',
          set.weightKg === null ? '' : round(kgToUnit(set.weightKg, unit), 2),
          set.completed ? 'yes' : 'no',
          e1 === null ? '' : round(kgToUnit(e1, unit), 1),
          i === 0 ? [s.note, e.note].filter(Boolean).join(' | ') : '',
        ]);
      });
    }
  }
  return toCsv(rows);
}

export function bodyweightToCsv(entries: Record<string, BodyweightEntry>, unit: Unit): string {
  const rows: unknown[][] = [['date', `weight_${unit}`]];
  Object.values(entries)
    .filter((e) => !e.deleted)
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach((e) => rows.push([e.date, round(kgToUnit(e.weightKg, unit), 2)]));
  return toCsv(rows);
}

export function exercisesToCsv(custom: Record<string, Exercise>): string {
  const rows: unknown[][] = [['id', 'name', 'muscle_group', 'equipment']];
  Object.values(custom)
    .filter((e) => !e.deleted)
    .forEach((e) => rows.push([e.id, e.name, e.muscleGroup, e.equipment ?? '']));
  return toCsv(rows);
}
