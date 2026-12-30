// Pure operations on a workout session. Every function returns a new object (no mutation).
import type { Template, Workout, WorkoutExercise, WorkoutSet } from './types';
import { uid } from './types';
import { initialSets, lastPerformance } from './history';

export function startWorkout(history: Workout[], now: number, template?: Template): Workout {
  const w: Workout = { id: uid(), startedAt: now, updatedAt: now, exercises: [] };
  if (!template) return w;
  return {
    ...w,
    templateId: template.id,
    templateName: template.name,
    exercises: template.exercises.map((te) => ({
      id: uid(),
      exerciseId: te.exerciseId,
      sets: initialSets(lastPerformance(history, te.exerciseId)?.sets, te),
    })),
  };
}

export function addExercise(w: Workout, exerciseId: string, history: Workout[]): Workout {
  const sets = initialSets(lastPerformance(history, exerciseId, w.id)?.sets);
  return { ...w, exercises: [...w.exercises, { id: uid(), exerciseId, sets }] };
}

export const removeExercise = (w: Workout, weId: string): Workout => ({
  ...w, exercises: w.exercises.filter((e) => e.id !== weId),
});

export function move<T>(list: T[], index: number, dir: -1 | 1): T[] {
  const j = index + dir;
  if (index < 0 || j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[index], out[j]] = [out[j], out[index]];
  return out;
}

export const moveExercise = (w: Workout, weId: string, dir: -1 | 1): Workout => ({
  ...w, exercises: move(w.exercises, w.exercises.findIndex((e) => e.id === weId), dir),
});

const mapExercise = (w: Workout, weId: string, fn: (e: WorkoutExercise) => WorkoutExercise): Workout => ({
  ...w, exercises: w.exercises.map((e) => (e.id === weId ? fn(e) : e)),
});

/** New set copies the values of the exercise's last set, so repeating a set is one tap. */
export const addSet = (w: Workout, weId: string, completed = false): Workout =>
  mapExercise(w, weId, (e) => {
    const last = e.sets[e.sets.length - 1];
    return { ...e, sets: [...e.sets, { id: uid(), reps: last?.reps ?? null, weight: last?.weight ?? null, completed }] };
  });

export const updateSet = (w: Workout, weId: string, setId: string, patch: Partial<Omit<WorkoutSet, 'id'>>): Workout =>
  mapExercise(w, weId, (e) => ({ ...e, sets: e.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)) }));

export const removeSet = (w: Workout, weId: string, setId: string): Workout =>
  mapExercise(w, weId, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) }));

export const setExerciseNote = (w: Workout, weId: string, note: string): Workout =>
  mapExercise(w, weId, (e) => ({ ...e, note }));

export const incompleteSetCount = (w: Workout) =>
  w.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.completed).length, 0);

/** Finishing keeps only completed sets (the user is warned first) and stamps the end time (FR-11, FR-12). */
export function finishWorkout(w: Workout, now: number): Workout {
  return {
    ...w,
    endedAt: now,
    updatedAt: now,
    exercises: w.exercises
      .map((e) => ({ ...e, sets: e.sets.filter((s) => s.completed) }))
      .filter((e) => e.sets.length > 0),
  };
}

export const durationMs = (w: Workout, now = Date.now()) => Math.max(0, (w.endedAt ?? now) - w.startedAt);

export function formatDuration(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

/** FR-14: turn a workout into a reusable template. */
export function templateFromWorkout(w: Workout, name: string, now: number): Template {
  return {
    id: uid(),
    name,
    updatedAt: now,
    exercises: w.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: Math.max(1, e.sets.length) })),
  };
}
