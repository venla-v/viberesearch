import type { TemplateExercise, Workout, WorkoutSet } from './types';
import { uid } from './types';
import { estimate1RM } from './oneRm';

/** Finished, non-deleted workouts, newest first. */
export const finishedWorkouts = (workouts: Workout[]) =>
  workouts.filter((w) => !w.deleted && w.endedAt != null).sort((a, b) => b.startedAt - a.startedAt);

const completedSetsOf = (w: Workout, exerciseId: string) =>
  w.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets.filter((s) => s.completed));

/** Every finished session that contains completed sets of the exercise, newest first (FR-22). */
export function exerciseHistory(workouts: Workout[], exerciseId: string, excludeWorkoutId?: string) {
  return finishedWorkouts(workouts)
    .filter((w) => w.id !== excludeWorkoutId)
    .map((workout) => ({ workout, sets: completedSetsOf(workout, exerciseId) }))
    .filter((h) => h.sets.length > 0);
}

/** The sets from the last time the user did this exercise (FR-18), or null if never done. */
export function lastPerformance(workouts: Workout[], exerciseId: string, excludeWorkoutId?: string) {
  return exerciseHistory(workouts, exerciseId, excludeWorkoutId)[0] ?? null;
}

/**
 * Pre-filled sets for a newly added exercise (FR-19). Last time's values win over template
 * targets; the template's planned set count wins over last time's set count.
 */
export function initialSets(previous: WorkoutSet[] | null | undefined, plan?: TemplateExercise): WorkoutSet[] {
  const prev = previous ?? [];
  const count = Math.max(1, plan?.sets ?? (prev.length || 1));
  return Array.from({ length: count }, (_, i) => {
    const p = prev[i] ?? prev[prev.length - 1];
    return { id: uid(), reps: p?.reps ?? plan?.reps ?? null, weight: p?.weight ?? plan?.weight ?? null, completed: false };
  });
}

export interface Bests {
  weight: number;
  e1rm: number;
}

/** Heaviest weight and best estimated 1RM across finished workouts, for PR highlighting (FR-20). */
export function personalBests(workouts: Workout[], exerciseId: string, excludeWorkoutId?: string): Bests | null {
  const sets = exerciseHistory(workouts, exerciseId, excludeWorkoutId).flatMap((h) => h.sets);
  if (!sets.length) return null;
  return {
    weight: Math.max(...sets.map((s) => s.weight ?? 0)),
    e1rm: Math.max(...sets.map((s) => estimate1RM(s.weight, s.reps) ?? 0)),
  };
}

export function isPersonalBest(set: WorkoutSet, bests: Bests | null): boolean {
  if (!bests || !set.completed || !set.weight) return false;
  return set.weight > bests.weight || (estimate1RM(set.weight, set.reps) ?? 0) > bests.e1rm;
}
