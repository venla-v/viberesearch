import type { Template, Workout, WExercise, WSet } from './types';
import { lastPerformance } from './history';
import { uid } from './id';

const set = (reps = 0, weight = 0): WSet => ({ id: uid(), reps, weight, done: false });
const touch = (w: Workout, exercises: WExercise[]): Workout => ({ ...w, exercises, updatedAt: Date.now() });
const mapEx = (w: Workout, key: string, f: (e: WExercise) => WExercise) =>
  touch(w, w.exercises.map((e) => (e.key === key ? f(e) : e)));

function exerciseEntry(exerciseId: string, history: Workout[], plan?: Template['items'][number]): WExercise {
  const prev = lastPerformance(history, exerciseId);
  const sets = prev
    ? prev.map((s) => set(s.reps, s.weight))
    : Array.from({ length: plan?.sets || 1 }, () => set(plan?.reps, plan?.weight));
  return { key: uid(), exerciseId, sets };
}

export function newWorkout(now: number, tpl?: Template, history: Workout[] = []): Workout {
  return {
    id: uid(), updatedAt: now, startedAt: now, templateId: tpl?.id,
    exercises: tpl ? tpl.items.map((it) => exerciseEntry(it.exerciseId, history, it)) : [],
  };
}

export const addExercise = (w: Workout, exerciseId: string, history: Workout[]) =>
  touch(w, [...w.exercises, exerciseEntry(exerciseId, history)]);

export const removeExercise = (w: Workout, key: string) => touch(w, w.exercises.filter((e) => e.key !== key));

export function moveExercise(w: Workout, index: number, dir: -1 | 1): Workout {
  const j = index + dir;
  if (j < 0 || j >= w.exercises.length) return w;
  const list = [...w.exercises];
  [list[index], list[j]] = [list[j], list[index]];
  return touch(w, list);
}

export const addSet = (w: Workout, key: string) =>
  mapEx(w, key, (e) => {
    const last = e.sets[e.sets.length - 1];
    return { ...e, sets: [...e.sets, set(last?.reps, last?.weight)] };
  });

export const updateSet = (w: Workout, key: string, id: string, patch: Partial<WSet>) =>
  mapEx(w, key, (e) => ({ ...e, sets: e.sets.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));

export const deleteSet = (w: Workout, key: string, id: string) =>
  mapEx(w, key, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== id) }));

export const toggleSetDone = (w: Workout, key: string, id: string) =>
  mapEx(w, key, (e) => ({ ...e, sets: e.sets.map((s) => (s.id === id ? { ...s, done: !s.done } : s)) }));

const counts = (s: WSet) => s.done && s.reps > 0;

/** Sets with reps that are not marked completed; finishing drops them, so the UI warns first. */
export const unfinishedSets = (w: Workout) => w.exercises.reduce((n, e) => n + e.sets.filter((s) => s.reps > 0 && !s.done).length, 0);

/**
 * Stamps the end time and keeps only completed sets (and exercises that still have any),
 * so pre-filled values that were never lifted don't become "last time" results.
 */
export function finishWorkout(w: Workout, now: number): Workout {
  const exercises = w.exercises
    .map((e) => ({ ...e, sets: e.sets.filter(counts) }))
    .filter((e) => e.sets.length);
  return { ...w, exercises, endedAt: now, updatedAt: now };
}

export const workoutToTemplate = (w: Workout, name: string): Template => ({
  id: uid(), updatedAt: Date.now(), name,
  items: w.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: e.sets.length })),
});
