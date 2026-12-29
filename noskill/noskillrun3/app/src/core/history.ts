import { estimateOneRepMax } from './oneRm';
import type { SetEntry, Workout } from './types';

/** Finished workouts sorted newest first. */
export function sortedHistory(workouts: Record<string, Workout>): Workout[] {
  return Object.values(workouts)
    .filter((w) => w.endedAt !== null)
    .sort((a, b) => b.startedAt - a.startedAt);
}

/** A set counts for history/statistics when it is completed and has reps. */
export function isCountedSet(s: SetEntry): boolean {
  return s.completed && s.reps !== null && s.reps > 0;
}

export interface ExercisePerformance {
  workoutId: string;
  workoutName: string;
  date: number; // workout start
  sets: SetEntry[]; // counted sets only, in logged order
}

/**
 * The most recent performance of an exercise before `before` (FR-18).
 * `excludeWorkoutId` lets the caller ignore the workout being edited.
 */
export function lastPerformance(
  workouts: Record<string, Workout>,
  exerciseId: string,
  options: { before?: number; excludeWorkoutId?: string } = {},
): ExercisePerformance | null {
  let best: ExercisePerformance | null = null;
  for (const w of Object.values(workouts)) {
    if (w.endedAt === null) continue;
    if (options.excludeWorkoutId && w.id === options.excludeWorkoutId) continue;
    if (options.before !== undefined && w.startedAt >= options.before) continue;
    if (best && w.startedAt <= best.date) continue;
    const sets = w.exercises
      .filter((e) => e.exerciseId === exerciseId)
      .flatMap((e) => e.sets)
      .filter(isCountedSet);
    if (sets.length === 0) continue;
    best = { workoutId: w.id, workoutName: w.name, date: w.startedAt, sets };
  }
  return best;
}

/** Every performance of an exercise, newest first (FR-22). */
export function exerciseHistory(workouts: Record<string, Workout>, exerciseId: string): ExercisePerformance[] {
  const out: ExercisePerformance[] = [];
  for (const w of sortedHistory(workouts)) {
    const sets = w.exercises
      .filter((e) => e.exerciseId === exerciseId)
      .flatMap((e) => e.sets)
      .filter(isCountedSet);
    if (sets.length) out.push({ workoutId: w.id, workoutName: w.name, date: w.startedAt, sets });
  }
  return out;
}

/** IDs of exercises that appear in history, most recently used first. */
export function recentlyUsedExerciseIds(workouts: Record<string, Workout>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of sortedHistory(workouts)) {
    for (const e of w.exercises) {
      if (!seen.has(e.exerciseId) && e.sets.some(isCountedSet)) {
        seen.add(e.exerciseId);
        out.push(e.exerciseId);
      }
    }
  }
  return out;
}

export interface PersonalBests {
  heaviestWeight: number | null; // kg
  bestE1rm: number | null; // kg
  /** Most reps ever done at a given weight (key: weight in kg, rounded to 0.01). */
  mostRepsAtWeight: Record<string, number>;
  mostReps: number | null;
}

function weightKey(kg: number | null): string {
  return (Math.round((kg ?? 0) * 100) / 100).toFixed(2);
}

export function personalBests(
  workouts: Record<string, Workout>,
  exerciseId: string,
  options: { excludeWorkoutId?: string; before?: number } = {},
): PersonalBests {
  const pb: PersonalBests = { heaviestWeight: null, bestE1rm: null, mostRepsAtWeight: {}, mostReps: null };
  for (const w of Object.values(workouts)) {
    if (w.endedAt === null) continue;
    if (options.excludeWorkoutId && w.id === options.excludeWorkoutId) continue;
    if (options.before !== undefined && w.startedAt >= options.before) continue;
    for (const e of w.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const s of e.sets) {
        if (!isCountedSet(s)) continue;
        const reps = s.reps as number;
        if (s.weight !== null && s.weight > 0) {
          pb.heaviestWeight = Math.max(pb.heaviestWeight ?? 0, s.weight);
        }
        const e1 = estimateOneRepMax(s.weight, reps);
        if (e1 !== null) pb.bestE1rm = Math.max(pb.bestE1rm ?? 0, e1);
        const k = weightKey(s.weight);
        pb.mostRepsAtWeight[k] = Math.max(pb.mostRepsAtWeight[k] ?? 0, reps);
        pb.mostReps = Math.max(pb.mostReps ?? 0, reps);
      }
    }
  }
  return pb;
}

export type RecordKind = 'weight' | 'e1rm' | 'reps';

/**
 * Which previous bests a set beats (FR-20). A first-ever performance is not
 * reported as a record (there is nothing to beat).
 */
export function recordsBeaten(set: SetEntry, pb: PersonalBests): RecordKind[] {
  if (!isCountedSet(set)) return [];
  const out: RecordKind[] = [];
  const hasHistory = pb.mostReps !== null;
  if (!hasHistory) return out;
  if (set.weight !== null && set.weight > 0 && pb.heaviestWeight !== null && set.weight > pb.heaviestWeight + 1e-9) {
    out.push('weight');
  }
  const e1 = estimateOneRepMax(set.weight, set.reps);
  if (e1 !== null && pb.bestE1rm !== null && e1 > pb.bestE1rm + 1e-9) out.push('e1rm');
  const prevReps = pb.mostRepsAtWeight[weightKey(set.weight)];
  if (prevReps !== undefined && (set.reps as number) > prevReps) out.push('reps');
  return out;
}

/** Short human summary of sets, grouping equal consecutive sets: "3×8 @ 60, 1×6 @ 65". */
export function summariseSets(sets: SetEntry[], formatW: (kg: number | null) => string): string {
  const groups: { count: number; reps: number | null; weight: number | null }[] = [];
  for (const s of sets) {
    const last = groups[groups.length - 1];
    if (last && last.reps === s.reps && last.weight === s.weight) last.count++;
    else groups.push({ count: 1, reps: s.reps, weight: s.weight });
  }
  return groups
    .map((g) =>
      g.weight && g.weight > 0 ? `${g.count}×${g.reps ?? 0} @ ${formatW(g.weight)}` : `${g.count}×${g.reps ?? 0}`,
    )
    .join(', ');
}
