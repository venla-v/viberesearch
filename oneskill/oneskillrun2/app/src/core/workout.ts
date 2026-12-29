import { getPreviousPerformance } from './history';
import { newId } from './id';
import type { ID, SessionExercise, SetEntry, TemplateExercise, WorkoutSession, WorkoutTemplate } from './types';

/**
 * Pure operations on a workout session (FR-7..FR-14, FR-17..FR-19).
 * Every function returns a new object; callers persist the result immediately (NFR-13).
 */

export function createEmptySession(now: number, name = 'Workout'): WorkoutSession {
  return { id: newId(), name, startedAt: now, createdAt: now, updatedAt: now, exercises: [] };
}

/**
 * FR-19: pre-fill new sets for an exercise.
 * 1. Previous performance (same reps/weight, not completed).
 * 2. Otherwise the template plan (planned sets, target reps/weight).
 * 3. Otherwise a single empty set.
 */
export function prefillSets(
  sessions: Record<ID, WorkoutSession> | WorkoutSession[],
  exerciseId: ID,
  plan?: Pick<TemplateExercise, 'plannedSets' | 'targetReps' | 'targetWeightKg'>,
  excludeSessionId?: ID,
): SetEntry[] {
  const prev = getPreviousPerformance(sessions, exerciseId, excludeSessionId);
  const planned = plan?.plannedSets && plan.plannedSets > 0 ? plan.plannedSets : undefined;
  if (prev) {
    const sets = prev.sets.map((s) => ({ id: newId(), reps: s.reps, weightKg: s.weightKg, completed: false }));
    // Respect a template's planned set count: trim, or extend by repeating the last previous set.
    if (planned !== undefined) {
      while (sets.length < planned) {
        const last = sets[sets.length - 1];
        sets.push({ ...last, id: newId() });
      }
      sets.length = planned;
    }
    return sets;
  }
  const count = planned ?? 1;
  return Array.from({ length: count }, () => ({
    id: newId(),
    reps: plan?.targetReps ?? 0,
    weightKg: plan?.targetWeightKg ?? 0,
    completed: false,
  }));
}

export function startFromTemplate(
  template: WorkoutTemplate,
  sessions: Record<ID, WorkoutSession> | WorkoutSession[],
  now: number,
): WorkoutSession {
  const s = createEmptySession(now, template.name);
  s.templateId = template.id;
  s.exercises = template.exercises.map((te) => ({
    id: newId(),
    exerciseId: te.exerciseId,
    sets: prefillSets(sessions, te.exerciseId, te),
  }));
  return s;
}

function touch(s: WorkoutSession, now: number, exercises: SessionExercise[]): WorkoutSession {
  return { ...s, exercises, updatedAt: now };
}

export function addExercise(
  s: WorkoutSession,
  exerciseId: ID,
  sessions: Record<ID, WorkoutSession> | WorkoutSession[],
  now: number,
): WorkoutSession {
  const ex: SessionExercise = { id: newId(), exerciseId, sets: prefillSets(sessions, exerciseId, undefined, s.id) };
  return touch(s, now, [...s.exercises, ex]);
}

export function removeExercise(s: WorkoutSession, sessionExerciseId: ID, now: number): WorkoutSession {
  return touch(
    s,
    now,
    s.exercises.filter((e) => e.id !== sessionExerciseId),
  );
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return list;
  const copy = list.slice();
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

export function moveExercise(s: WorkoutSession, sessionExerciseId: ID, delta: number, now: number): WorkoutSession {
  const i = s.exercises.findIndex((e) => e.id === sessionExerciseId);
  const moved = moveItem(s.exercises, i, i + delta);
  return moved === s.exercises ? s : touch(s, now, moved);
}

function mapExercise(
  s: WorkoutSession,
  sessionExerciseId: ID,
  now: number,
  fn: (e: SessionExercise) => SessionExercise,
): WorkoutSession {
  return touch(
    s,
    now,
    s.exercises.map((e) => (e.id === sessionExerciseId ? fn(e) : e)),
  );
}

/** Adds a set copying the last set's reps/weight (fast logging, NFR-1). */
export function addSet(s: WorkoutSession, sessionExerciseId: ID, now: number): WorkoutSession {
  return mapExercise(s, sessionExerciseId, now, (e) => {
    const last = e.sets[e.sets.length - 1];
    const set: SetEntry = { id: newId(), reps: last?.reps ?? 0, weightKg: last?.weightKg ?? 0, completed: false };
    return { ...e, sets: [...e.sets, set] };
  });
}

export function updateSet(
  s: WorkoutSession,
  sessionExerciseId: ID,
  setId: ID,
  patch: Partial<Omit<SetEntry, 'id'>>,
  now: number,
): WorkoutSession {
  return mapExercise(s, sessionExerciseId, now, (e) => ({
    ...e,
    sets: e.sets.map((x) => (x.id === setId ? sanitizeSet({ ...x, ...patch }) : x)),
  }));
}

function sanitizeSet(set: SetEntry): SetEntry {
  const reps = Number.isFinite(set.reps) ? Math.max(0, Math.round(set.reps)) : 0;
  const weightKg = Number.isFinite(set.weightKg) ? Math.max(0, set.weightKg) : 0;
  return { ...set, reps, weightKg };
}

export function toggleSetCompleted(s: WorkoutSession, sessionExerciseId: ID, setId: ID, now: number): WorkoutSession {
  const ex = s.exercises.find((e) => e.id === sessionExerciseId);
  const set = ex?.sets.find((x) => x.id === setId);
  if (!set) return s;
  return updateSet(s, sessionExerciseId, setId, { completed: !set.completed }, now);
}

export function removeSet(s: WorkoutSession, sessionExerciseId: ID, setId: ID, now: number): WorkoutSession {
  return mapExercise(s, sessionExerciseId, now, (e) => ({ ...e, sets: e.sets.filter((x) => x.id !== setId) }));
}

export function setExerciseNote(s: WorkoutSession, sessionExerciseId: ID, notes: string, now: number): WorkoutSession {
  return mapExercise(s, sessionExerciseId, now, (e) => ({ ...e, notes: notes || undefined }));
}

export function setSessionNote(s: WorkoutSession, notes: string, now: number): WorkoutSession {
  return { ...s, notes: notes || undefined, updatedAt: now };
}

/**
 * FR-11/FR-12: finish the workout. Records end time. Sets that were never completed are
 * dropped (they were pre-filled suggestions), as are exercises left with no sets.
 */
export function finishSession(s: WorkoutSession, now: number): WorkoutSession {
  const exercises = s.exercises
    .map((e) => ({ ...e, sets: e.sets.filter((x) => x.completed) }))
    .filter((e) => e.sets.length > 0);
  return { ...s, exercises, endedAt: Math.max(now, s.startedAt), updatedAt: now };
}

export function sessionDurationMs(s: WorkoutSession, now: number = Date.now()): number {
  return Math.max(0, (s.endedAt ?? now) - s.startedAt);
}

export function completedSetCount(s: WorkoutSession): number {
  return s.exercises.reduce((n, e) => n + e.sets.filter((x) => x.completed).length, 0);
}

export function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const sec = totalSec % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Marks every set that has reps as completed (used by "Mark all done and finish"). */
export function completeAllSets(s: WorkoutSession, now: number): WorkoutSession {
  return touch(
    s,
    now,
    s.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => (x.reps > 0 ? { ...x, completed: true } : x)) })),
  );
}

export function incompleteSetCount(s: WorkoutSession): number {
  return s.exercises.reduce((n, e) => n + e.sets.filter((x) => !x.completed).length, 0);
}
