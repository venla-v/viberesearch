import { estimateOneRepMax } from './oneRepMax';
import type { ID, SetEntry, WorkoutSession } from './types';

/** Finished, non-deleted sessions, newest first. */
export function finishedSessions(sessions: WorkoutSession[]): WorkoutSession[] {
  return sessions
    .filter((s) => !s.deleted && s.endedAt != null)
    .sort((a, b) => b.startedAt - a.startedAt);
}

/** A set counts as "performed" when it is completed and has reps. */
export function isPerformed(set: SetEntry): boolean {
  return set.completed && set.reps != null && set.reps > 0;
}

export interface ExercisePerformance {
  sessionId: ID;
  sessionName: string;
  date: number;
  sets: SetEntry[];
  note?: string;
}

/**
 * All past performances of an exercise, newest first (FR-22).
 * Only completed sets are included; sessions where the exercise had no
 * completed sets are skipped.
 */
export function exerciseHistory(
  sessions: WorkoutSession[],
  exerciseId: ID,
  options: { excludeSessionId?: ID; before?: number } = {},
): ExercisePerformance[] {
  const out: ExercisePerformance[] = [];
  for (const s of finishedSessions(sessions)) {
    if (s.id === options.excludeSessionId) continue;
    if (options.before != null && s.startedAt >= options.before) continue;
    const sets: SetEntry[] = [];
    let note: string | undefined;
    for (const ex of s.exercises) {
      if (ex.exerciseId !== exerciseId) continue;
      sets.push(...ex.sets.filter(isPerformed));
      if (ex.note) note = ex.note;
    }
    if (sets.length > 0) out.push({ sessionId: s.id, sessionName: s.name, date: s.startedAt, sets, note });
  }
  return out;
}

/** The most recent previous performance of an exercise, or null (FR-18). */
export function lastPerformance(
  sessions: WorkoutSession[],
  exerciseId: ID,
  options: { excludeSessionId?: ID; before?: number } = {},
): ExercisePerformance | null {
  return exerciseHistory(sessions, exerciseId, options)[0] ?? null;
}

export interface PersonalBests {
  heaviestKg: number | null;
  mostReps: number | null;
  bestE1rmKg: number | null;
}

export function personalBests(
  sessions: WorkoutSession[],
  exerciseId: ID,
  options: { excludeSessionId?: ID; before?: number } = {},
): PersonalBests {
  let heaviestKg: number | null = null;
  let mostReps: number | null = null;
  let bestE1rmKg: number | null = null;
  for (const p of exerciseHistory(sessions, exerciseId, options)) {
    for (const set of p.sets) {
      if (set.weightKg != null && (heaviestKg == null || set.weightKg > heaviestKg)) heaviestKg = set.weightKg;
      if (set.reps != null && (mostReps == null || set.reps > mostReps)) mostReps = set.reps;
      const e = estimateOneRepMax(set.weightKg, set.reps);
      if (e != null && (bestE1rmKg == null || e > bestE1rmKg)) bestE1rmKg = e;
    }
  }
  return { heaviestKg, mostReps, bestE1rmKg };
}

export type RecordKind = 'weight' | 'reps' | 'e1rm';

/**
 * Which previous bests a set beats (FR-20). Returns an empty list when there is
 * no previous history for the exercise (a first time is not a "record").
 */
export function recordsBeaten(set: SetEntry, bests: PersonalBests): RecordKind[] {
  if (!isPerformed(set)) return [];
  const out: RecordKind[] = [];
  if (set.weightKg != null && bests.heaviestKg != null && set.weightKg > bests.heaviestKg) out.push('weight');
  if (set.reps != null && bests.mostReps != null && set.reps > bests.mostReps) out.push('reps');
  const e = estimateOneRepMax(set.weightKg, set.reps);
  if (e != null && bests.bestE1rmKg != null && e > bests.bestE1rmKg + 1e-9) out.push('e1rm');
  return out;
}
