import { lastPerformance, prefillSets } from './history';
import type { Session, SessionExercise, Template, WorkoutSet } from './types';

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

function exerciseEntry(exerciseId: string, history: Session[], planned?: Template['items'][number]): SessionExercise {
  const prev = lastPerformance(history, exerciseId);
  return { exerciseId, sets: prefillSets(prev?.sets ?? [], planned) };
}

export function startSession(template: Template | null, history: Session[], now = Date.now()): Session {
  return {
    id: newId(),
    name: template?.name ?? 'Workout',
    templateId: template?.id,
    startedAt: now,
    updatedAt: now,
    exercises: (template?.items ?? []).map((it) => exerciseEntry(it.exerciseId, history, it)),
  };
}

const touch = (s: Session, exercises: SessionExercise[]): Session => ({ ...s, exercises, updatedAt: Date.now() });

export function addExercise(s: Session, exerciseId: string, history: Session[]): Session {
  return touch(s, [...s.exercises, exerciseEntry(exerciseId, history)]);
}

export function removeExercise(s: Session, index: number): Session {
  return touch(s, s.exercises.filter((_, i) => i !== index));
}

export function move<T>(list: T[], index: number, delta: number): T[] {
  const to = index + delta;
  if (to < 0 || to >= list.length) return list;
  const copy = [...list];
  [copy[index], copy[to]] = [copy[to], copy[index]];
  return copy;
}

export function moveExercise(s: Session, index: number, delta: number): Session {
  return touch(s, move(s.exercises, index, delta));
}

const mapExercise = (s: Session, index: number, fn: (e: SessionExercise) => SessionExercise) =>
  touch(s, s.exercises.map((e, i) => (i === index ? fn(e) : e)));

// A new set copies the previous set's numbers so the user only adjusts what changed (NFR-1).
export function addSet(s: Session, index: number): Session {
  return mapExercise(s, index, (e) => {
    const last = e.sets[e.sets.length - 1];
    return { ...e, sets: [...e.sets, { id: newId(), reps: last?.reps ?? 8, weight: last?.weight ?? 20, done: false }] };
  });
}

export function updateSet(s: Session, index: number, setId: string, patch: Partial<Omit<WorkoutSet, 'id'>>): Session {
  return mapExercise(s, index, (e) => ({ ...e, sets: e.sets.map((x) => (x.id === setId ? { ...x, ...patch } : x)) }));
}

export function deleteSet(s: Session, index: number, setId: string): Session {
  return mapExercise(s, index, (e) => ({ ...e, sets: e.sets.filter((x) => x.id !== setId) }));
}

export function setExerciseNote(s: Session, index: number, note: string): Session {
  return mapExercise(s, index, (e) => ({ ...e, note }));
}

export const unfinishedSetCount = (s: Session) =>
  s.exercises.reduce((n, e) => n + e.sets.filter((x) => !x.done).length, 0);

// Finishing keeps only completed sets, so history and statistics reflect what was actually lifted.
export function finishSession(s: Session, now = Date.now()): Session {
  const exercises = s.exercises
    .map((e) => ({ ...e, sets: e.sets.filter((x) => x.done) }))
    .filter((e) => e.sets.length > 0);
  return { ...s, exercises, endedAt: now, updatedAt: now };
}

export const durationMs = (s: Session, now = Date.now()) => (s.endedAt ?? now) - s.startedAt;

export function formatDuration(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

export function sessionToTemplate(s: Session, name: string, now = Date.now()): Template {
  return {
    id: newId(),
    name,
    updatedAt: now,
    items: s.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: e.sets.length || undefined })),
  };
}
