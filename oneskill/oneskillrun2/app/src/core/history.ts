import { estimateOneRm } from './oneRm';
import type { ID, SessionExercise, SetEntry, WorkoutSession } from './types';

/** Finished, non-deleted sessions, newest first. */
export function finishedSessions(sessions: Record<ID, WorkoutSession> | WorkoutSession[]): WorkoutSession[] {
  const list = Array.isArray(sessions) ? sessions : Object.values(sessions);
  return list.filter((s) => !s.deleted && s.endedAt !== undefined).sort((a, b) => b.startedAt - a.startedAt);
}

/** Sets that count for history/statistics: completed sets with reps > 0. */
export function countedSets(sets: SetEntry[]): SetEntry[] {
  return sets.filter((s) => s.completed && s.reps > 0);
}

export interface PreviousPerformance {
  sessionId: ID;
  date: number;
  sets: SetEntry[];
}

/**
 * FR-18: the sets from the last time the user did this exercise (most recent finished
 * session containing it with at least one completed set). If the exercise appears more
 * than once in that session, the occurrences are concatenated.
 */
export function getPreviousPerformance(
  sessions: Record<ID, WorkoutSession> | WorkoutSession[],
  exerciseId: ID,
  excludeSessionId?: ID,
): PreviousPerformance | null {
  for (const s of finishedSessions(sessions)) {
    if (s.id === excludeSessionId) continue;
    const sets = s.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => countedSets(e.sets));
    if (sets.length > 0) return { sessionId: s.id, date: s.startedAt, sets };
  }
  return null;
}

export interface ExerciseSessionSummary {
  sessionId: ID;
  date: number;
  sets: SetEntry[];
  /** Heaviest weight lifted in a counted set. */
  topSetWeightKg: number;
  /** Reps done at the top-set weight (max). */
  topSetReps: number;
  /** Best estimated 1RM across the counted sets. */
  bestE1rmKg: number;
  totalReps: number;
  volumeKg: number;
}

export function summarizeSets(sets: SetEntry[]): Omit<ExerciseSessionSummary, 'sessionId' | 'date' | 'sets'> {
  let topSetWeightKg = 0;
  let topSetReps = 0;
  let bestE1rmKg = 0;
  let totalReps = 0;
  let volumeKg = 0;
  for (const s of sets) {
    if (s.weightKg > topSetWeightKg || (s.weightKg === topSetWeightKg && s.reps > topSetReps)) {
      topSetWeightKg = s.weightKg;
      topSetReps = s.reps;
    }
    bestE1rmKg = Math.max(bestE1rmKg, estimateOneRm(s.weightKg, s.reps));
    totalReps += s.reps;
    volumeKg += s.reps * s.weightKg;
  }
  return { topSetWeightKg, topSetReps, bestE1rmKg, totalReps, volumeKg };
}

/** FR-22: full history of one exercise, newest first. Sessions without counted sets are skipped. */
export function exerciseHistory(
  sessions: Record<ID, WorkoutSession> | WorkoutSession[],
  exerciseId: ID,
): ExerciseSessionSummary[] {
  const out: ExerciseSessionSummary[] = [];
  for (const s of finishedSessions(sessions)) {
    const sets = s.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => countedSets(e.sets));
    if (sets.length === 0) continue;
    out.push({ sessionId: s.id, date: s.startedAt, sets, ...summarizeSets(sets) });
  }
  return out;
}

export interface PersonalBests {
  heaviestKg: number;
  /** Most reps in a single set at any weight. */
  mostReps: number;
  bestE1rmKg: number;
}

/** Bests from finished sessions before `beforeTime` (exclusive), excluding one session. */
export function personalBests(
  sessions: Record<ID, WorkoutSession> | WorkoutSession[],
  exerciseId: ID,
  excludeSessionId?: ID,
): PersonalBests | null {
  let found = false;
  const pb: PersonalBests = { heaviestKg: 0, mostReps: 0, bestE1rmKg: 0 };
  for (const s of finishedSessions(sessions)) {
    if (s.id === excludeSessionId) continue;
    for (const e of s.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const set of countedSets(e.sets)) {
        found = true;
        pb.heaviestKg = Math.max(pb.heaviestKg, set.weightKg);
        pb.mostReps = Math.max(pb.mostReps, set.reps);
        pb.bestE1rmKg = Math.max(pb.bestE1rmKg, estimateOneRm(set.weightKg, set.reps));
      }
    }
  }
  return found ? pb : null;
}

export type RecordKind = 'weight' | 'reps' | 'e1rm';

/** FR-20: which previous bests this set beats. Empty if there is no prior history (first time is not a "record"). */
export function recordsBeaten(set: SetEntry, pb: PersonalBests | null): RecordKind[] {
  if (!pb || !set.completed || set.reps <= 0) return [];
  const out: RecordKind[] = [];
  if (set.weightKg > pb.heaviestKg) out.push('weight');
  if (set.reps > pb.mostReps) out.push('reps');
  if (estimateOneRm(set.weightKg, set.reps) > pb.bestE1rmKg + 1e-9) out.push('e1rm');
  return out;
}

/** Compact text like "3 × 8 @ 60 kg" is built in the UI; this groups identical consecutive sets. */
export function groupSets(sets: SetEntry[]): { count: number; reps: number; weightKg: number }[] {
  const out: { count: number; reps: number; weightKg: number }[] = [];
  for (const s of sets) {
    const last = out[out.length - 1];
    if (last && last.reps === s.reps && last.weightKg === s.weightKg) last.count++;
    else out.push({ count: 1, reps: s.reps, weightKg: s.weightKg });
  }
  return out;
}

export function exerciseIdsInSession(s: WorkoutSession): Set<ID> {
  return new Set(s.exercises.map((e: SessionExercise) => e.exerciseId));
}
