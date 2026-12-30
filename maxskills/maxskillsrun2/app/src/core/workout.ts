import { Session, SessionExercise, Template, WorkoutSet } from './types';
import { lastPerformance } from './history';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

/**
 * Build the sets for an exercise newly added to a workout (FR-18/19):
 * pre-filled from the last time it was done, otherwise from template targets.
 */
export function prefillSets(history: Session[], exerciseId: string, plannedSets?: number,
  target?: { reps?: number; weightKg?: number }): WorkoutSet[] {
  const last = lastPerformance(history, exerciseId);
  const prev = last ? last.sets : [];
  const count = plannedSets ?? Math.max(prev.length, 1);
  return Array.from({ length: count }, (_, i) => {
    const src = prev[i] ?? prev[prev.length - 1];
    return {
      id: uid(),
      reps: src?.reps ?? target?.reps ?? 8,
      weightKg: src?.weightKg ?? target?.weightKg ?? 0,
      completed: false,
    };
  });
}

export function startWorkout(history: Session[], template?: Template, now = Date.now()): Session {
  return {
    id: uid(),
    updatedAt: now,
    startedAt: now,
    templateId: template?.id,
    exercises: (template?.exercises ?? []).map(te => ({
      id: uid(),
      exerciseId: te.exerciseId,
      sets: prefillSets(history, te.exerciseId, te.plannedSets, { reps: te.targetReps, weightKg: te.targetWeightKg }),
    })),
  };
}

export function addExercise(s: Session, history: Session[], exerciseId: string): Session {
  const ex: SessionExercise = { id: uid(), exerciseId, sets: prefillSets(history, exerciseId) };
  return { ...s, exercises: [...s.exercises, ex] };
}

export function removeExercise(s: Session, sessionExerciseId: string): Session {
  return { ...s, exercises: s.exercises.filter(e => e.id !== sessionExerciseId) };
}

export function moveItem<T>(list: T[], index: number, delta: number): T[] {
  const to = index + delta;
  if (to < 0 || to >= list.length) return list;
  const copy = [...list];
  const [item] = copy.splice(index, 1);
  copy.splice(to, 0, item);
  return copy;
}

export function moveExercise(s: Session, index: number, delta: number): Session {
  return { ...s, exercises: moveItem(s.exercises, index, delta) };
}

function mapExercise(s: Session, seId: string, fn: (e: SessionExercise) => SessionExercise): Session {
  return { ...s, exercises: s.exercises.map(e => (e.id === seId ? fn(e) : e)) };
}

/** Adds a set copying the previous set's values, so a new set is one tap. */
export function addSet(s: Session, seId: string): Session {
  return mapExercise(s, seId, e => {
    const last = e.sets[e.sets.length - 1];
    return { ...e, sets: [...e.sets, { id: uid(), reps: last?.reps ?? 8, weightKg: last?.weightKg ?? 0, completed: false }] };
  });
}

export function updateSet(s: Session, seId: string, setId: string, patch: Partial<Omit<WorkoutSet, 'id'>>): Session {
  return mapExercise(s, seId, e => ({
    ...e,
    sets: e.sets.map(x => (x.id === setId ? sanitizeSet({ ...x, ...patch }) : x)),
  }));
}

export function deleteSet(s: Session, seId: string, setId: string): Session {
  return mapExercise(s, seId, e => ({ ...e, sets: e.sets.filter(x => x.id !== setId) }));
}

export function setExerciseNote(s: Session, seId: string, note: string): Session {
  return mapExercise(s, seId, e => ({ ...e, note }));
}

/** Reps and weight are user input: keep them finite and non-negative. */
function sanitizeSet(x: WorkoutSet): WorkoutSet {
  const clean = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
  return { ...x, reps: Math.round(clean(x.reps)), weightKg: clean(x.weightKg) };
}

export function finishWorkout(s: Session, now = Date.now()): Session {
  return { ...s, endedAt: s.endedAt ?? now, updatedAt: now };
}

export const durationMs = (s: Session, now = Date.now()) => (s.endedAt ?? now) - s.startedAt;

/** Saves a workout's exercise list as a reusable template (FR-14). */
export function templateFromSession(s: Session, name: string, now = Date.now()): Template {
  return {
    id: uid(), updatedAt: now, name,
    exercises: s.exercises.map(e => ({ exerciseId: e.exerciseId, plannedSets: Math.max(e.sets.length, 1) })),
  };
}
