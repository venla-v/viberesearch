import type { Session, SessionExercise, Template, WorkoutSet } from '../types';
import { lastPerformance } from './history';
import { uid } from './id';

const blankSet = (weight = 0, reps = 0): WorkoutSet => ({ id: uid(), weight, reps, completed: false });

/** Sets for a newly added exercise: last time's numbers (FR-19), padded/trimmed to a planned count if given. */
function prefill(exerciseId: string, history: Session[], current: { id: string; startedAt: number }, planned?: { sets: number; reps?: number; weight?: number }): WorkoutSet[] {
  const prev = lastPerformance(history, exerciseId, current)?.sets ?? [];
  if (!planned) return prev.length ? prev.map((s) => blankSet(s.weight, s.reps)) : [blankSet()];
  return Array.from({ length: Math.max(1, planned.sets) }, (_, i) => {
    const p = prev[Math.min(i, prev.length - 1)];
    return p ? blankSet(p.weight, p.reps) : blankSet(planned.weight ?? 0, planned.reps ?? 0);
  });
}

export function startSession(template: Template | null, history: Session[], now: number): Session {
  const id = uid();
  return {
    id, updatedAt: now, startedAt: now,
    name: template?.name ?? 'Workout',
    templateId: template?.id,
    exercises: (template?.items ?? []).map((it) => ({ id: uid(), exerciseId: it.exerciseId, sets: prefill(it.exerciseId, history, { id, startedAt: now }, it) })),
  };
}

const mapEx = (s: Session, exId: string, fn: (e: SessionExercise) => SessionExercise): Session => ({
  ...s, exercises: s.exercises.map((e) => (e.id === exId ? fn(e) : e)),
});

export const addExercise = (s: Session, exerciseId: string, history: Session[]): Session => ({
  ...s, exercises: [...s.exercises, { id: uid(), exerciseId, sets: prefill(exerciseId, history, s) }],
});

export const removeExercise = (s: Session, exId: string): Session => ({ ...s, exercises: s.exercises.filter((e) => e.id !== exId) });

export function moveExercise(s: Session, index: number, delta: number): Session {
  const to = index + delta;
  if (to < 0 || to >= s.exercises.length) return s;
  const exercises = [...s.exercises];
  [exercises[index], exercises[to]] = [exercises[to], exercises[index]];
  return { ...s, exercises };
}

/** New set copies the previous one so repeated sets need no typing (NFR-1). */
export const addSet = (s: Session, exId: string) =>
  mapEx(s, exId, (e) => {
    const last = e.sets.at(-1);
    return { ...e, sets: [...e.sets, blankSet(last?.weight, last?.reps)] };
  });

export const updateSet = (s: Session, exId: string, setId: string, patch: Partial<Pick<WorkoutSet, 'weight' | 'reps'>>) =>
  mapEx(s, exId, (e) => ({ ...e, sets: e.sets.map((x) => (x.id === setId ? { ...x, ...patch } : x)) }));

export const removeSet = (s: Session, exId: string, setId: string) => mapEx(s, exId, (e) => ({ ...e, sets: e.sets.filter((x) => x.id !== setId) }));

export const toggleSet = (s: Session, exId: string, setId: string) =>
  mapEx(s, exId, (e) => ({ ...e, sets: e.sets.map((x) => (x.id === setId ? { ...x, completed: !x.completed } : x)) }));

export const finishSession = (s: Session, now: number): Session => ({ ...s, endedAt: now, updatedAt: now });

/** FR-14 */
export const sessionToTemplate = (s: Session, name: string, now: number): Template => ({
  id: uid(), updatedAt: now, name,
  items: s.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: Math.max(1, e.sets.length) })),
});
