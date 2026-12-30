import { newId } from './ids';
import { estimateOneRepMax } from './oneRepMax';
import type { TemplateExercise, Workout, WorkoutSet } from './types';

export const finished = (workouts: Workout[]) =>
  workouts.filter((w) => w.endedAt != null).sort((a, b) => b.startedAt - a.startedAt);

export interface Performance {
  workoutId: string;
  date: number;
  sets: WorkoutSet[];
}

/**
 * FR-18: the sets from the most recent finished workout that contains the exercise.
 * Only completed sets with reps count. `excludeWorkoutId` skips the workout being edited.
 */
export function lastPerformance(workouts: Workout[], exerciseId: string, excludeWorkoutId?: string): Performance | null {
  for (const w of finished(workouts)) {
    if (w.id === excludeWorkoutId) continue;
    const sets = w.exercises
      .filter((e) => e.exerciseId === exerciseId)
      .flatMap((e) => e.sets)
      .filter((s) => s.completed && s.reps != null);
    if (sets.length) return { workoutId: w.id, date: w.startedAt, sets };
  }
  return null;
}

/**
 * FR-19 (+ FR-5): new sets pre-filled from last time. The template's planned set count wins
 * when given; values come from the matching previous set, then the template targets.
 */
export function prefillSets(prev: Performance | null, plan?: Pick<TemplateExercise, 'plannedSets' | 'targetReps' | 'targetWeightKg'>): WorkoutSet[] {
  const count = plan?.plannedSets ?? (prev?.sets.length || 1);
  return Array.from({ length: count }, (_, i) => {
    const p = prev?.sets[Math.min(i, prev.sets.length - 1)];
    return {
      id: newId(),
      reps: p?.reps ?? plan?.targetReps ?? null,
      weightKg: p?.weightKg ?? plan?.targetWeightKg ?? null,
      completed: false,
    };
  });
}

/** The previous set at the same position, shown next to each new set in the "Previous" column. */
export const previousSetAt = (prev: Performance | null, index: number): WorkoutSet | undefined => prev?.sets[index];

export interface ExerciseSession {
  workoutId: string;
  workoutName: string;
  date: number;
  sets: WorkoutSet[];
  topSetKg: number | null;
  bestE1rmKg: number | null;
  totalReps: number;
  volumeKg: number;
}

function summarize(sets: WorkoutSet[]) {
  let topSetKg: number | null = null;
  let bestE1rmKg: number | null = null;
  let totalReps = 0;
  let volumeKg = 0;
  for (const s of sets) {
    totalReps += s.reps ?? 0;
    volumeKg += (s.reps ?? 0) * (s.weightKg ?? 0);
    if (s.weightKg != null && (s.reps ?? 0) > 0 && (topSetKg == null || s.weightKg > topSetKg)) topSetKg = s.weightKg;
    const e = estimateOneRepMax(s.weightKg, s.reps);
    if (e != null && (bestE1rmKg == null || e > bestE1rmKg)) bestE1rmKg = e;
  }
  return { topSetKg, bestE1rmKg, totalReps, volumeKg };
}

/** FR-22: every finished session of one exercise, newest first (completed sets only). */
export function exerciseHistory(workouts: Workout[], exerciseId: string): ExerciseSession[] {
  const out: ExerciseSession[] = [];
  for (const w of finished(workouts)) {
    const sets = w.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets).filter((s) => s.completed);
    if (!sets.length) continue;
    out.push({ workoutId: w.id, workoutName: w.name, date: w.startedAt, sets, ...summarize(sets) });
  }
  return out;
}

export interface Bests {
  maxWeightKg: number | null;
  maxReps: number | null;
  maxE1rmKg: number | null;
}

/** Best results for an exercise across finished workouts, optionally excluding one workout. */
export function personalBests(workouts: Workout[], exerciseId: string, excludeWorkoutId?: string): Bests {
  const b: Bests = { maxWeightKg: null, maxReps: null, maxE1rmKg: null };
  for (const s of exerciseHistory(workouts.filter((w) => w.id !== excludeWorkoutId), exerciseId).flatMap((x) => x.sets)) {
    if (s.weightKg != null && (s.reps ?? 0) > 0 && (b.maxWeightKg == null || s.weightKg > b.maxWeightKg)) b.maxWeightKg = s.weightKg;
    if (s.reps != null && (b.maxReps == null || s.reps > b.maxReps)) b.maxReps = s.reps;
    const e = estimateOneRepMax(s.weightKg, s.reps);
    if (e != null && (b.maxE1rmKg == null || e > b.maxE1rmKg)) b.maxE1rmKg = e;
  }
  return b;
}

export type RecordKind = 'weight' | 'e1rm' | 'reps';

/** FR-20: which previous bests a completed set beats. Nothing counts as a record the first time. */
export function recordsBeaten(set: WorkoutSet, bests: Bests): RecordKind[] {
  if (!set.completed || set.reps == null || set.reps <= 0) return [];
  const out: RecordKind[] = [];
  if (set.weightKg != null && bests.maxWeightKg != null && set.weightKg > bests.maxWeightKg) out.push('weight');
  const e = estimateOneRepMax(set.weightKg, set.reps);
  if (e != null && bests.maxE1rmKg != null && e > bests.maxE1rmKg) out.push('e1rm');
  if (bests.maxReps != null && set.reps > bests.maxReps && (set.weightKg ?? 0) >= (bests.maxWeightKg ?? 0)) out.push('reps');
  return out;
}

export function setSummary(sets: WorkoutSet[]) {
  return summarize(sets);
}
