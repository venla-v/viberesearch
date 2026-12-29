import { estimateOneRepMax } from './oneRepMax';
import { newId } from './ids';
import type { TemplateExercise, WorkoutSession, WorkoutSet } from './types';

/** Finished, not-deleted workouts, newest first. */
export function finishedWorkouts(workouts: WorkoutSession[]): WorkoutSession[] {
  return workouts
    .filter((w) => !w.deletedAt && w.endedAt != null)
    .sort((a, b) => b.startedAt - a.startedAt);
}

export interface ExercisePerformance {
  workoutId: string;
  date: number;
  sets: WorkoutSet[];
}

/**
 * Full history of one exercise (FR-22): one entry per finished workout that contains it,
 * newest first. Only completed sets are included; if the exercise appears twice in a
 * workout the sets are concatenated in order.
 */
export function exerciseHistory(
  workouts: WorkoutSession[],
  exerciseId: string,
  excludeWorkoutId?: string,
): ExercisePerformance[] {
  const out: ExercisePerformance[] = [];
  for (const w of finishedWorkouts(workouts)) {
    if (w.id === excludeWorkoutId) continue;
    const sets = w.exercises
      .filter((e) => e.exerciseId === exerciseId)
      .flatMap((e) => e.sets.filter((s) => s.completed));
    if (sets.length > 0) out.push({ workoutId: w.id, date: w.startedAt, sets });
  }
  return out;
}

/** The most recent time the user did this exercise (FR-18), or null if never. */
export function lastPerformance(
  workouts: WorkoutSession[],
  exerciseId: string,
  excludeWorkoutId?: string,
): ExercisePerformance | null {
  return exerciseHistory(workouts, exerciseId, excludeWorkoutId)[0] ?? null;
}

/**
 * Builds the sets for an exercise newly added to a workout (FR-19).
 * - The number of sets is the template's planned sets if given, otherwise the number of
 *   sets done last time, otherwise 1.
 * - Each set copies reps/weight from the previous session's set at the same position
 *   (or its last set if this one has more), falling back to template targets, then 0.
 * - Pre-filled sets are never marked completed.
 */
export function prefillSets(
  previous: ExercisePerformance | null,
  plan?: Pick<TemplateExercise, 'plannedSets' | 'targetReps' | 'targetWeightKg'> | null,
): WorkoutSet[] {
  const prevSets = previous?.sets ?? [];
  const count = plan?.plannedSets && plan.plannedSets > 0 ? plan.plannedSets : prevSets.length || 1;
  const sets: WorkoutSet[] = [];
  for (let i = 0; i < count; i++) {
    const p = prevSets[Math.min(i, prevSets.length - 1)];
    sets.push({
      id: newId(),
      reps: p?.reps ?? plan?.targetReps ?? 0,
      weightKg: p?.weightKg ?? plan?.targetWeightKg ?? 0,
      completed: false,
    });
  }
  return sets;
}

export interface PersonalBests {
  heaviestWeightKg: number;
  mostReps: number;
  bestE1rmKg: number;
}

/** Best values ever achieved for an exercise in finished workouts (excluding one workout). */
export function personalBests(
  workouts: WorkoutSession[],
  exerciseId: string,
  excludeWorkoutId?: string,
): PersonalBests | null {
  const hist = exerciseHistory(workouts, exerciseId, excludeWorkoutId);
  if (hist.length === 0) return null;
  const best: PersonalBests = { heaviestWeightKg: 0, mostReps: 0, bestE1rmKg: 0 };
  for (const h of hist) {
    for (const s of h.sets) {
      best.heaviestWeightKg = Math.max(best.heaviestWeightKg, s.weightKg);
      best.mostReps = Math.max(best.mostReps, s.reps);
      best.bestE1rmKg = Math.max(best.bestE1rmKg, estimateOneRepMax(s.weightKg, s.reps));
    }
  }
  return best;
}

export type RecordKind = 'weight' | 'reps' | 'e1rm';

/**
 * Which previous bests a completed set beats (FR-20). Returns an empty list when there is
 * no earlier history (the first time is not called a record) or the set is not completed.
 */
export function recordsBeaten(set: WorkoutSet, bests: PersonalBests | null): RecordKind[] {
  if (!bests || !set.completed || set.reps <= 0) return [];
  const out: RecordKind[] = [];
  if (set.weightKg > bests.heaviestWeightKg) out.push('weight');
  if (set.reps > bests.mostReps) out.push('reps');
  if (estimateOneRepMax(set.weightKg, set.reps) > bests.bestE1rmKg + 1e-9) out.push('e1rm');
  return out;
}
