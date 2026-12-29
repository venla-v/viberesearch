import { estimate1RM } from './oneRM';
import type { SetEntry, Workout } from './types';

/** Finished, non-deleted workouts sorted newest first. */
export function finishedWorkouts(workouts: Workout[]): Workout[] {
  return workouts
    .filter((w) => !w.deletedAt && w.endedAt != null)
    .sort((a, b) => b.startedAt - a.startedAt);
}

/** A set counts as performed when it has reps or weight recorded. */
export function hasData(s: SetEntry): boolean {
  return s.reps != null || s.weight != null;
}

/** Sets actually performed: completed sets if any are completed, otherwise any set with data. */
export function performedSets(sets: SetEntry[]): SetEntry[] {
  const withData = sets.filter(hasData);
  const completed = withData.filter((s) => s.completed);
  return completed.length > 0 ? completed : withData;
}

export interface ExerciseOccurrence {
  workoutId: string;
  workoutName: string;
  startedAt: number;
  sets: SetEntry[];
}

/**
 * FR-22: every finished workout in which the exercise was performed, newest
 * first. If an exercise appears twice in a workout its sets are combined.
 */
export function exerciseHistory(
  workouts: Workout[],
  exerciseId: string,
  opts: { excludeWorkoutId?: string; before?: number } = {},
): ExerciseOccurrence[] {
  const out: ExerciseOccurrence[] = [];
  for (const w of finishedWorkouts(workouts)) {
    if (opts.excludeWorkoutId && w.id === opts.excludeWorkoutId) continue;
    if (opts.before != null && w.startedAt >= opts.before) continue;
    const sets = w.exercises
      .filter((e) => e.exerciseId === exerciseId)
      .flatMap((e) => performedSets(e.sets));
    if (sets.length > 0) {
      out.push({ workoutId: w.id, workoutName: w.name, startedAt: w.startedAt, sets });
    }
  }
  return out;
}

/** FR-18: the most recent time the exercise was performed, or null. */
export function lastPerformance(
  workouts: Workout[],
  exerciseId: string,
  opts: { excludeWorkoutId?: string; before?: number } = {},
): ExerciseOccurrence | null {
  return exerciseHistory(workouts, exerciseId, opts)[0] ?? null;
}

export interface PrefillTarget {
  plannedSets?: number;
  targetReps?: number;
  targetWeight?: number;
}

/**
 * FR-19: build new (uncompleted) sets for an exercise, pre-filled from the
 * previous performance. Template targets (FR-5) fill in only when there is no
 * previous value. The number of sets is the planned count if given, otherwise
 * the previous count, otherwise one.
 */
export function prefillSets(
  previous: ExerciseOccurrence | null,
  target: PrefillTarget | undefined,
  makeId: () => string,
): SetEntry[] {
  const prev = previous?.sets ?? [];
  const count = Math.max(1, target?.plannedSets ?? (prev.length || 1));
  const sets: SetEntry[] = [];
  for (let i = 0; i < count; i++) {
    const p = prev[i] ?? prev[prev.length - 1];
    sets.push({
      id: makeId(),
      reps: p?.reps ?? target?.targetReps ?? null,
      weight: p?.weight ?? target?.targetWeight ?? null,
      completed: false,
    });
  }
  return sets;
}

export interface PersonalBests {
  maxWeight: number | null;
  best1RM: number | null;
  /** For each weight lifted, the most reps done with at least that weight. */
  repsAtWeight: Array<{ weight: number; reps: number }>;
}

export function personalBests(occurrences: ExerciseOccurrence[]): PersonalBests {
  let maxWeight: number | null = null;
  let best1RM: number | null = null;
  const pairs: Array<{ weight: number; reps: number }> = [];
  for (const o of occurrences) {
    for (const s of o.sets) {
      if (s.weight != null && (maxWeight == null || s.weight > maxWeight)) maxWeight = s.weight;
      const e = estimate1RM(s.weight, s.reps);
      if (e != null && (best1RM == null || e > best1RM)) best1RM = e;
      if (s.reps != null) pairs.push({ weight: s.weight ?? 0, reps: s.reps });
    }
  }
  return { maxWeight, best1RM, repsAtWeight: pairs };
}

export type PRKind = 'weight' | 'e1rm' | 'reps';

/**
 * FR-20: which previous bests a set beats. Returns an empty list when there
 * is no history (a first-ever set is not a "beaten" record).
 */
export function beatenRecords(set: SetEntry, bests: PersonalBests, hasHistory: boolean): PRKind[] {
  if (!hasHistory || !hasData(set)) return [];
  const out: PRKind[] = [];
  const EPS = 1e-9;
  if (set.weight != null && set.weight > 0 && (bests.maxWeight == null || set.weight > bests.maxWeight + EPS)) {
    out.push('weight');
  }
  const e = estimate1RM(set.weight, set.reps);
  if (e != null && (bests.best1RM == null || e > bests.best1RM + EPS)) out.push('e1rm');
  if (set.reps != null && set.reps > 0) {
    const w = set.weight ?? 0;
    const comparable = bests.repsAtWeight.filter((p) => p.weight >= w - EPS);
    // Only a reps record if the weight has been lifted before (otherwise it is a weight record).
    if (comparable.length > 0) {
      const prevMax = comparable.reduce((m, p) => Math.max(m, p.reps), 0);
      if (set.reps > prevMax) out.push('reps');
    }
  }
  return out;
}
