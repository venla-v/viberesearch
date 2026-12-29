// Pure operations for logging a workout session (FR-7..FR-14, FR-18/19).
// Every function returns a new Workout; inputs are never mutated.

import { lastPerformance } from './history';
import { newId } from './ids';
import type { SetEntry, Template, TemplateExercise, Workout, WorkoutExercise } from './types';

export const DEFAULT_NEW_SETS = 3;

function touch(w: Workout, now: number): Workout {
  return { ...w, updatedAt: now };
}

function moveItem<T>(arr: T[], from: number, to: number): T[] {
  if (from < 0 || from >= arr.length || to < 0 || to >= arr.length || from === to) return arr;
  const copy = arr.slice();
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item as T);
  return copy;
}

export function makeSet(reps: number | null, weight: number | null): SetEntry {
  return { id: newId(), reps, weight, completed: false, completedAt: null };
}

/**
 * Builds the initial sets for an exercise added to a workout. Previous values
 * pre-fill the sets (FR-19). Template planning decides the count when given;
 * otherwise the previous session's count is reused.
 */
export function prefillSets(
  history: Record<string, Workout>,
  exerciseId: string,
  plan?: Pick<TemplateExercise, 'plannedSets' | 'targetReps' | 'targetWeight'>,
  before?: number,
): SetEntry[] {
  const prev = lastPerformance(history, exerciseId, { before });
  const count =
    plan?.plannedSets && plan.plannedSets > 0 ? plan.plannedSets : prev ? prev.sets.length : DEFAULT_NEW_SETS;
  const sets: SetEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (prev && prev.sets.length) {
      const p = prev.sets[Math.min(i, prev.sets.length - 1)] as SetEntry;
      sets.push(makeSet(p.reps, p.weight));
    } else {
      sets.push(makeSet(plan?.targetReps ?? null, plan?.targetWeight ?? null));
    }
  }
  return sets;
}

export function startEmptyWorkout(now: number, name = 'Workout'): Workout {
  return { id: newId(), name, templateId: null, startedAt: now, endedAt: null, exercises: [], updatedAt: now };
}

export function startWorkoutFromTemplate(template: Template, history: Record<string, Workout>, now: number): Workout {
  return {
    id: newId(),
    name: template.name,
    templateId: template.id,
    startedAt: now,
    endedAt: null,
    exercises: template.exercises.map((te) => ({
      id: newId(),
      exerciseId: te.exerciseId,
      sets: prefillSets(history, te.exerciseId, te, now),
    })),
    updatedAt: now,
  };
}

export function addExercise(w: Workout, exerciseId: string, history: Record<string, Workout>, now: number): Workout {
  const ex: WorkoutExercise = {
    id: newId(),
    exerciseId,
    sets: prefillSets(history, exerciseId, undefined, w.endedAt === null ? now : w.startedAt),
  };
  return touch({ ...w, exercises: [...w.exercises, ex] }, now);
}

export function removeExercise(w: Workout, workoutExerciseId: string, now: number): Workout {
  return touch({ ...w, exercises: w.exercises.filter((e) => e.id !== workoutExerciseId) }, now);
}

export function moveExercise(w: Workout, workoutExerciseId: string, delta: number, now: number): Workout {
  const from = w.exercises.findIndex((e) => e.id === workoutExerciseId);
  const moved = moveItem(w.exercises, from, from + delta);
  return moved === w.exercises ? w : touch({ ...w, exercises: moved }, now);
}

function updateExercise(
  w: Workout,
  workoutExerciseId: string,
  fn: (e: WorkoutExercise) => WorkoutExercise,
  now: number,
): Workout {
  return touch({ ...w, exercises: w.exercises.map((e) => (e.id === workoutExerciseId ? fn(e) : e)) }, now);
}

/** Adds a set, copying the values of the last set of that exercise for speed. */
export function addSet(w: Workout, workoutExerciseId: string, now: number): Workout {
  return updateExercise(
    w,
    workoutExerciseId,
    (e) => {
      const last = e.sets[e.sets.length - 1];
      return { ...e, sets: [...e.sets, makeSet(last?.reps ?? null, last?.weight ?? null)] };
    },
    now,
  );
}

export function updateSet(
  w: Workout,
  workoutExerciseId: string,
  setId: string,
  patch: Partial<Pick<SetEntry, 'reps' | 'weight'>>,
  now: number,
): Workout {
  return updateExercise(
    w,
    workoutExerciseId,
    (e) => ({ ...e, sets: e.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)) }),
    now,
  );
}

export function deleteSet(w: Workout, workoutExerciseId: string, setId: string, now: number): Workout {
  return updateExercise(w, workoutExerciseId, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) }), now);
}

export function toggleSetCompleted(w: Workout, workoutExerciseId: string, setId: string, now: number): Workout {
  return updateExercise(
    w,
    workoutExerciseId,
    (e) => ({
      ...e,
      sets: e.sets.map((s) =>
        s.id === setId ? { ...s, completed: !s.completed, completedAt: !s.completed ? now : null } : s,
      ),
    }),
    now,
  );
}

export function setExerciseNote(w: Workout, workoutExerciseId: string, note: string, now: number): Workout {
  return updateExercise(w, workoutExerciseId, (e) => ({ ...e, note }), now);
}

export function setWorkoutNote(w: Workout, note: string, now: number): Workout {
  return touch({ ...w, note }, now);
}

export function renameWorkout(w: Workout, name: string, now: number): Workout {
  return touch({ ...w, name }, now);
}

export function incompleteSetCount(w: Workout): number {
  return w.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.completed).length, 0);
}

export function completedSetCount(w: Workout): number {
  return w.exercises.reduce((n, e) => n + e.sets.filter((s) => s.completed).length, 0);
}

export type IncompleteSetPolicy = 'keep' | 'drop' | 'complete';

/**
 * Finishes a workout (FR-11, FR-12): records end time and handles sets the
 * user did not tick. Exercises left without sets are removed.
 */
export function finishWorkout(w: Workout, now: number, policy: IncompleteSetPolicy = 'keep'): Workout {
  const exercises = w.exercises
    .map((e) => {
      let sets = e.sets;
      if (policy === 'drop') sets = sets.filter((s) => s.completed);
      if (policy === 'complete')
        sets = sets.map((s) => (s.completed || s.reps === null ? s : { ...s, completed: true, completedAt: now }));
      return { ...e, sets };
    })
    .filter((e) => e.sets.length > 0);
  return { ...w, exercises, endedAt: Math.max(now, w.startedAt), updatedAt: now };
}

export function workoutDurationMs(w: Workout, now = Date.now()): number {
  return Math.max(0, (w.endedAt ?? now) - w.startedAt);
}

/** Changes a finished workout's start time and duration, keeping it consistent. */
export function setWorkoutTimes(w: Workout, startedAt: number, durationMs: number, now: number): Workout {
  return { ...w, startedAt, endedAt: startedAt + Math.max(0, durationMs), updatedAt: now };
}

/** Creates a template from a workout (FR-14), keeping set counts and last values as targets. */
export function templateFromWorkout(w: Workout, name: string, now: number): Template {
  return {
    id: newId(),
    name: name.trim() || w.name,
    exercises: w.exercises.map((e) => {
      const last = e.sets[e.sets.length - 1];
      return {
        id: newId(),
        exerciseId: e.exerciseId,
        plannedSets: Math.max(1, e.sets.length),
        targetReps: last?.reps ?? null,
        targetWeight: last?.weight ?? null,
      };
    }),
    createdAt: now,
    updatedAt: now,
  };
}

export function formatDuration(ms: number): string {
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) return `${h} h ${m} min`;
  return `${m} min`;
}

export function formatClock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
