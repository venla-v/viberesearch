import { newId } from './ids';
import type { Template, Workout, WorkoutExercise, WorkoutSet } from './types';
import { lastPerformance, prefillSets } from './history';

/** Pure workout operations. Every function returns a new Workout and never mutates its input. */

const touch = (w: Workout, now: number): Workout => ({ ...w, updatedAt: now });

export function startEmptyWorkout(name: string, now: number): Workout {
  return { id: newId(), name, startedAt: now, exercises: [], updatedAt: now };
}

export function startFromTemplate(template: Template, history: Workout[], now: number): Workout {
  return {
    id: newId(),
    name: template.name,
    templateId: template.id,
    startedAt: now,
    exercises: template.exercises.map((te) => ({
      id: newId(),
      exerciseId: te.exerciseId,
      sets: prefillSets(lastPerformance(history, te.exerciseId), te),
    })),
    updatedAt: now,
  };
}

export function addExercise(w: Workout, exerciseId: string, history: Workout[], now: number): Workout {
  const ex: WorkoutExercise = {
    id: newId(), exerciseId, sets: prefillSets(lastPerformance(history, exerciseId, w.id)),
  };
  return touch({ ...w, exercises: [...w.exercises, ex] }, now);
}

export function removeExercise(w: Workout, workoutExerciseId: string, now: number): Workout {
  return touch({ ...w, exercises: w.exercises.filter((e) => e.id !== workoutExerciseId) }, now);
}

/** Move an item by `delta` positions (−1 up, +1 down). Out-of-range moves are ignored. */
export function move<T>(list: T[], index: number, delta: number): T[] {
  const to = index + delta;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return list;
  const copy = list.slice();
  const [item] = copy.splice(index, 1);
  copy.splice(to, 0, item);
  return copy;
}

export function moveExercise(w: Workout, workoutExerciseId: string, delta: number, now: number): Workout {
  const i = w.exercises.findIndex((e) => e.id === workoutExerciseId);
  return touch({ ...w, exercises: move(w.exercises, i, delta) }, now);
}

function mapExercise(w: Workout, weId: string, fn: (e: WorkoutExercise) => WorkoutExercise, now: number): Workout {
  return touch({ ...w, exercises: w.exercises.map((e) => (e.id === weId ? fn(e) : e)) }, now);
}

/** Adds a set, copying the values of the last set in this exercise so the user only adjusts what changed. */
export function addSet(w: Workout, weId: string, now: number): Workout {
  return mapExercise(w, weId, (e) => {
    const last = e.sets[e.sets.length - 1];
    const set: WorkoutSet = { id: newId(), reps: last?.reps ?? null, weightKg: last?.weightKg ?? null, completed: false };
    return { ...e, sets: [...e.sets, set] };
  }, now);
}

export function updateSet(w: Workout, weId: string, setId: string, patch: Partial<Omit<WorkoutSet, 'id'>>, now: number): Workout {
  return mapExercise(w, weId, (e) => ({ ...e, sets: e.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)) }), now);
}

/**
 * Mark a set done (FR-10). If the next set is still empty, it gets the same values, so the
 * next set is one tap away too (NFR-1).
 */
export function completeSet(w: Workout, weId: string, setId: string, now: number): Workout {
  return mapExercise(w, weId, (e) => {
    const i = e.sets.findIndex((s) => s.id === setId);
    if (i < 0) return e;
    const done = { ...e.sets[i], completed: true };
    const sets = e.sets.slice();
    sets[i] = done;
    const next = sets[i + 1];
    if (next && !next.completed && next.reps == null && next.weightKg == null) {
      sets[i + 1] = { ...next, reps: done.reps, weightKg: done.weightKg };
    }
    return { ...e, sets };
  }, now);
}

export function removeSet(w: Workout, weId: string, setId: string, now: number): Workout {
  return mapExercise(w, weId, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) }), now);
}

export function setExerciseNote(w: Workout, weId: string, note: string, now: number): Workout {
  return mapExercise(w, weId, (e) => ({ ...e, note: note || undefined }), now);
}

/** A set can only be completed when it has reps. Weight may be empty (bodyweight exercises). */
export const canComplete = (s: WorkoutSet) => s.reps != null && s.reps > 0;

export const incompleteSetCount = (w: Workout) =>
  w.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.completed).length, 0);

/**
 * Finishing records the end time (FR-11) and keeps only completed sets; exercises left
 * with no sets are dropped. The UI asks for confirmation first when sets would be dropped.
 */
export function finishWorkout(w: Workout, now: number): Workout {
  const exercises = w.exercises
    .map((e) => ({ ...e, sets: e.sets.filter((s) => s.completed) }))
    .filter((e) => e.sets.length > 0);
  return { ...w, exercises, endedAt: w.endedAt ?? now, updatedAt: now };
}

export const durationMs = (w: Workout) => (w.endedAt ?? w.startedAt) - w.startedAt;

export function formatDuration(ms: number): string {
  const totalMin = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h ? `${h} h ${m} min` : `${m} min`;
}

/** Elapsed clock for the active workout: "12:05" or "1:02:05". */
export function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** FR-14: turn a workout into a reusable template. */
export function templateFromWorkout(w: Workout, name: string, now: number): Template {
  return {
    id: newId(),
    name,
    createdAt: now,
    updatedAt: now,
    exercises: w.exercises.map((e) => ({ id: newId(), exerciseId: e.exerciseId, plannedSets: e.sets.length || undefined })),
  };
}
