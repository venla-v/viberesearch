import { lastPerformance } from './history';
import { uid } from './ids';
import type { ActiveWorkout, LoggedSet, Session, SessionExercise, Template, TemplateExercise } from './types';

type HasExercises = { exercises: SessionExercise[] };
type SessionsInput = Record<string, Session> | Session[];

/**
 * Builds the starting sets for an exercise. Previous results pre-fill the values (FR-19);
 * the template's planned set count decides how many sets (FR-5), falling back to last time's count.
 */
export function buildSets(exerciseId: string, sessions: SessionsInput, planned?: TemplateExercise, excludeSessionId?: string): LoggedSet[] {
  const prev = lastPerformance(exerciseId, sessions, { excludeSessionId });
  const count = Math.max(1, planned?.plannedSets ?? prev?.sets.length ?? 1);
  return Array.from({ length: count }, (_, i) => {
    const src = prev?.sets[Math.min(i, prev.sets.length - 1)];
    return {
      id: uid(),
      reps: src?.reps ?? planned?.targetReps ?? null,
      weightKg: src?.weightKg ?? planned?.targetWeightKg ?? null,
      completed: false,
    };
  });
}

export function startWorkout(opts: { sessions: SessionsInput; now: number; name: string; template?: Template }): ActiveWorkout {
  const { template, sessions, now } = opts;
  return {
    id: uid(),
    name: template?.name ?? opts.name,
    templateId: template?.id ?? null,
    startedAt: now,
    exercises: (template?.exercises ?? []).map((te) => ({ id: uid(), exerciseId: te.exerciseId, sets: buildSets(te.exerciseId, sessions, te) })),
  };
}

export function addExercise<T extends HasExercises>(w: T, exerciseId: string, sessions: SessionsInput, excludeSessionId?: string): T {
  return { ...w, exercises: [...w.exercises, { id: uid(), exerciseId, sets: buildSets(exerciseId, sessions, undefined, excludeSessionId) }] };
}

export function removeExercise<T extends HasExercises>(w: T, rowId: string): T {
  return { ...w, exercises: w.exercises.filter((e) => e.id !== rowId) };
}

export function moveItem<I>(list: I[], from: number, to: number): I[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return list;
  const copy = list.slice();
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

export function moveExercise<T extends HasExercises>(w: T, rowId: string, delta: number): T {
  const i = w.exercises.findIndex((e) => e.id === rowId);
  return { ...w, exercises: moveItem(w.exercises, i, i + delta) };
}

function mapExercise<T extends HasExercises>(w: T, rowId: string, fn: (e: SessionExercise) => SessionExercise): T {
  return { ...w, exercises: w.exercises.map((e) => (e.id === rowId ? fn(e) : e)) };
}

export function setExerciseNote<T extends HasExercises>(w: T, rowId: string, note: string): T {
  return mapExercise(w, rowId, (e) => ({ ...e, note }));
}

/** Adds a set that copies the previous set's values, so the user only adjusts what changed. */
export function addSet<T extends HasExercises>(w: T, rowId: string): T {
  return mapExercise(w, rowId, (e) => {
    const last = e.sets[e.sets.length - 1];
    return { ...e, sets: [...e.sets, { id: uid(), reps: last?.reps ?? null, weightKg: last?.weightKg ?? null, completed: false }] };
  });
}

export function updateSet<T extends HasExercises>(w: T, rowId: string, setId: string, patch: Partial<Omit<LoggedSet, 'id'>>): T {
  return mapExercise(w, rowId, (e) => ({ ...e, sets: e.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)) }));
}

export function removeSet<T extends HasExercises>(w: T, rowId: string, setId: string): T {
  return mapExercise(w, rowId, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) }));
}

export function toggleSetCompleted<T extends HasExercises>(w: T, rowId: string, setId: string): T {
  return mapExercise(w, rowId, (e) => ({ ...e, sets: e.sets.map((s) => (s.id === setId ? { ...s, completed: !s.completed } : s)) }));
}

export function countIncompleteSets(w: HasExercises): number {
  return w.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.completed && ((s.reps ?? 0) > 0 || (s.weightKg ?? 0) > 0)).length, 0);
}

export function completeAllSets<T extends HasExercises>(w: T): T {
  return {
    ...w,
    exercises: w.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ((s.reps ?? 0) > 0 ? { ...s, completed: true } : s)) })),
  };
}

/** Removes sets with nothing entered and exercises with no sets left. */
export function cleanUp<T extends HasExercises>(w: T): T {
  return {
    ...w,
    exercises: w.exercises
      .map((e) => ({ ...e, sets: e.sets.filter((s) => s.completed || s.reps !== null || s.weightKg !== null) }))
      .filter((e) => e.sets.length > 0),
  };
}

/** Finishing records the end time automatically (FR-11) and produces the history record (FR-12, FR-17). */
export function finishWorkout(w: ActiveWorkout, now: number): Session {
  const cleaned = cleanUp(w);
  return {
    id: w.id,
    name: w.name.trim() || 'Workout',
    templateId: w.templateId ?? null,
    startedAt: w.startedAt,
    endedAt: Math.max(now, w.startedAt),
    note: w.note,
    exercises: cleaned.exercises,
    updatedAt: now,
  };
}

export function durationMs(s: { startedAt: number; endedAt: number }): number {
  return Math.max(0, s.endedAt - s.startedAt);
}

export function formatDuration(ms: number): string {
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

/** Saves a workout as a reusable template (FR-14), keeping the number of sets as the plan. */
export function workoutToTemplate(w: HasExercises, name: string, now: number): Template {
  return {
    id: uid(),
    name: name.trim(),
    createdAt: now,
    updatedAt: now,
    exercises: w.exercises.map((e) => ({ id: uid(), exerciseId: e.exerciseId, plannedSets: Math.max(1, e.sets.length) })),
  };
}
