/**
 * Pure operations on workout sessions and templates. Every function returns a new object
 * and stamps updatedAt so the change syncs. Callers pass `now` so logic stays testable.
 */
import { lastPerformance, prefillSets } from './history';
import { newId } from './ids';
import type {
  TemplateExercise,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSet,
  WorkoutTemplate,
} from './types';

export function createEmptyWorkout(now: number, name = 'Workout'): WorkoutSession {
  return {
    id: newId(),
    updatedAt: now,
    name,
    templateId: null,
    startedAt: now,
    endedAt: null,
    exercises: [],
  };
}

export function createWorkoutFromTemplate(
  template: WorkoutTemplate,
  history: WorkoutSession[],
  now: number,
): WorkoutSession {
  return {
    ...createEmptyWorkout(now, template.name),
    templateId: template.id,
    exercises: template.exercises.map((te) => ({
      key: newId(),
      exerciseId: te.exerciseId,
      sets: prefillSets(lastPerformance(history, te.exerciseId), te),
    })),
  };
}

function touch(w: WorkoutSession, now: number, exercises: WorkoutExercise[]): WorkoutSession {
  return { ...w, exercises, updatedAt: now };
}

export function addExercise(
  w: WorkoutSession,
  exerciseId: string,
  history: WorkoutSession[],
  now: number,
): WorkoutSession {
  const sets = prefillSets(lastPerformance(history, exerciseId, w.id));
  return touch(w, now, [...w.exercises, { key: newId(), exerciseId, sets }]);
}

export function removeExercise(w: WorkoutSession, key: string, now: number): WorkoutSession {
  return touch(
    w,
    now,
    w.exercises.filter((e) => e.key !== key),
  );
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return list;
  const copy = list.slice();
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

export function moveExercise(w: WorkoutSession, key: string, delta: number, now: number): WorkoutSession {
  const i = w.exercises.findIndex((e) => e.key === key);
  const moved = moveItem(w.exercises, i, i + delta);
  return moved === w.exercises ? w : touch(w, now, moved);
}

function mapExercise(
  w: WorkoutSession,
  key: string,
  now: number,
  fn: (e: WorkoutExercise) => WorkoutExercise,
): WorkoutSession {
  return touch(
    w,
    now,
    w.exercises.map((e) => (e.key === key ? fn(e) : e)),
  );
}

/** Adds a set that copies the previous set's reps and weight so the user only adjusts changes. */
export function addSet(w: WorkoutSession, key: string, now: number, completed = false): WorkoutSession {
  return mapExercise(w, key, now, (e) => {
    const last = e.sets[e.sets.length - 1];
    const set: WorkoutSet = {
      id: newId(),
      reps: last?.reps ?? 0,
      weightKg: last?.weightKg ?? 0,
      completed,
    };
    return { ...e, sets: [...e.sets, set] };
  });
}

export function updateSet(
  w: WorkoutSession,
  key: string,
  setId: string,
  patch: Partial<Omit<WorkoutSet, 'id'>>,
  now: number,
): WorkoutSession {
  return mapExercise(w, key, now, (e) => ({
    ...e,
    sets: e.sets.map((s) => (s.id === setId ? sanitizeSet({ ...s, ...patch }) : s)),
  }));
}

function sanitizeSet(s: WorkoutSet): WorkoutSet {
  return {
    ...s,
    reps: Math.max(0, Math.round(Number.isFinite(s.reps) ? s.reps : 0)),
    weightKg: Math.max(0, Number.isFinite(s.weightKg) ? s.weightKg : 0),
  };
}

export function deleteSet(w: WorkoutSession, key: string, setId: string, now: number): WorkoutSession {
  return mapExercise(w, key, now, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) }));
}

export function toggleSetCompleted(w: WorkoutSession, key: string, setId: string, now: number): WorkoutSession {
  return mapExercise(w, key, now, (e) => ({
    ...e,
    sets: e.sets.map((s) => (s.id === setId ? { ...s, completed: !s.completed } : s)),
  }));
}

export function setExerciseNote(w: WorkoutSession, key: string, note: string, now: number): WorkoutSession {
  return mapExercise(w, key, now, (e) => ({ ...e, note }));
}

export function countIncompleteSets(w: WorkoutSession): number {
  return w.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.completed).length, 0);
}

export function countCompletedSets(w: WorkoutSession): number {
  return w.exercises.reduce((n, e) => n + e.sets.filter((s) => s.completed).length, 0);
}

/**
 * Finishes a workout (FR-11, FR-12): records the end time, drops sets that were not
 * marked completed and exercises left with no sets. Only completed sets go to history.
 */
export function finishWorkout(w: WorkoutSession, now: number): WorkoutSession {
  const exercises = w.exercises
    .map((e) => ({ ...e, sets: e.sets.filter((s) => s.completed) }))
    .filter((e) => e.sets.length > 0);
  return { ...w, exercises, endedAt: Math.max(now, w.startedAt), updatedAt: now };
}

/** Duration in ms; for an active workout it is the time elapsed so far. */
export function workoutDuration(w: WorkoutSession, now: number): number {
  return Math.max(0, (w.endedAt ?? now) - w.startedAt);
}

export function formatDuration(ms: number): string {
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) return `${h} h ${m} min`;
  if (totalMin > 0) return `${m} min`;
  return `${Math.floor(ms / 1000)} s`;
}

/** Elapsed clock for the active workout header, e.g. 1:05:09 or 12:03. */
export function formatClock(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

// ---------- templates ----------

export function createTemplate(name: string, now: number): WorkoutTemplate {
  return { id: newId(), updatedAt: now, name: name.trim(), exercises: [] };
}

export function addTemplateExercise(t: WorkoutTemplate, exerciseId: string, now: number): WorkoutTemplate {
  const entry: TemplateExercise = { key: newId(), exerciseId, plannedSets: 3 };
  return { ...t, exercises: [...t.exercises, entry], updatedAt: now };
}

export function removeTemplateExercise(t: WorkoutTemplate, key: string, now: number): WorkoutTemplate {
  return { ...t, exercises: t.exercises.filter((e) => e.key !== key), updatedAt: now };
}

export function moveTemplateExercise(t: WorkoutTemplate, key: string, delta: number, now: number): WorkoutTemplate {
  const i = t.exercises.findIndex((e) => e.key === key);
  const moved = moveItem(t.exercises, i, i + delta);
  return moved === t.exercises ? t : { ...t, exercises: moved, updatedAt: now };
}

export function updateTemplateExercise(
  t: WorkoutTemplate,
  key: string,
  patch: Partial<Omit<TemplateExercise, 'key' | 'exerciseId'>>,
  now: number,
): WorkoutTemplate {
  return {
    ...t,
    exercises: t.exercises.map((e) => (e.key === key ? { ...e, ...patch } : e)),
    updatedAt: now,
  };
}

export function duplicateTemplate(t: WorkoutTemplate, now: number, copySuffix = '(copy)'): WorkoutTemplate {
  return {
    id: newId(),
    updatedAt: now,
    deletedAt: null,
    name: `${t.name} ${copySuffix}`,
    exercises: t.exercises.map((e) => ({ ...e, key: newId() })),
  };
}

/** FR-14: turn a workout (typically one started empty) into a reusable template. */
export function templateFromWorkout(w: WorkoutSession, name: string, now: number): WorkoutTemplate {
  return {
    id: newId(),
    updatedAt: now,
    name: name.trim() || w.name,
    exercises: w.exercises.map((e) => ({
      key: newId(),
      exerciseId: e.exerciseId,
      plannedSets: Math.max(1, e.sets.length),
    })),
  };
}
