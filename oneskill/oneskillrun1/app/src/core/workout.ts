import { lastPerformance } from './history';
import { newId } from './ids';
import type {
  ID,
  SessionExercise,
  SetEntry,
  TemplateExercise,
  WorkoutSession,
  WorkoutTemplate,
} from './types';

/**
 * Pure, immutable operations on a workout session. Every function returns a new
 * session object with a fresh `updatedAt`, so callers can persist after each change.
 */

type Clock = () => number;
const systemClock: Clock = () => Date.now();

function touch(s: WorkoutSession, now: Clock): WorkoutSession {
  return { ...s, updatedAt: now() };
}

function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return list;
  const copy = list.slice();
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}
export { moveItem };

/**
 * Builds the initial sets for an exercise from the previous performance (FR-19)
 * and an optional template plan (FR-5). Previous values win over template targets,
 * because they reflect what the user actually lifted last time.
 */
export function prefillSets(
  history: WorkoutSession[],
  exerciseId: ID,
  plan?: Pick<TemplateExercise, 'plannedSets' | 'targetReps' | 'targetWeightKg'>,
  options: { excludeSessionId?: ID; before?: number } = {},
): SetEntry[] {
  const prev = lastPerformance(history, exerciseId, options);
  const count = plan?.plannedSets ?? prev?.sets.length ?? 1;
  const sets: SetEntry[] = [];
  for (let i = 0; i < Math.max(1, count); i++) {
    const p = prev?.sets[Math.min(i, prev.sets.length - 1)];
    sets.push({
      id: newId(),
      reps: p?.reps ?? plan?.targetReps ?? null,
      weightKg: p?.weightKg ?? plan?.targetWeightKg ?? null,
      completed: false,
    });
  }
  return sets;
}

export function createEmptySession(name: string, now: Clock = systemClock): WorkoutSession {
  const t = now();
  return { id: newId(), name, startedAt: t, updatedAt: t, exercises: [] };
}

export function createSessionFromTemplate(
  template: WorkoutTemplate,
  history: WorkoutSession[],
  now: Clock = systemClock,
): WorkoutSession {
  const t = now();
  return {
    id: newId(),
    name: template.name,
    templateId: template.id,
    startedAt: t,
    updatedAt: t,
    exercises: template.exercises.map((te) => ({
      id: newId(),
      exerciseId: te.exerciseId,
      sets: prefillSets(history, te.exerciseId, te),
    })),
  };
}

export function addExercise(
  s: WorkoutSession,
  exerciseId: ID,
  history: WorkoutSession[],
  now: Clock = systemClock,
): WorkoutSession {
  // Only results from before this workout count as "previous" (matters when editing an old workout).
  const ex: SessionExercise = {
    id: newId(),
    exerciseId,
    sets: prefillSets(history, exerciseId, undefined, { excludeSessionId: s.id, before: s.startedAt }),
  };
  return touch({ ...s, exercises: [...s.exercises, ex] }, now);
}

export function removeExercise(s: WorkoutSession, sessionExerciseId: ID, now: Clock = systemClock): WorkoutSession {
  return touch({ ...s, exercises: s.exercises.filter((e) => e.id !== sessionExerciseId) }, now);
}

export function moveExercise(s: WorkoutSession, from: number, to: number, now: Clock = systemClock): WorkoutSession {
  const exercises = moveItem(s.exercises, from, to);
  return exercises === s.exercises ? s : touch({ ...s, exercises }, now);
}

function mapExercise(
  s: WorkoutSession,
  sessionExerciseId: ID,
  fn: (e: SessionExercise) => SessionExercise,
  now: Clock,
): WorkoutSession {
  return touch({ ...s, exercises: s.exercises.map((e) => (e.id === sessionExerciseId ? fn(e) : e)) }, now);
}

/** Adds a set that copies the reps/weight of the exercise's last set, so the user only adjusts what changed. */
export function addSet(s: WorkoutSession, sessionExerciseId: ID, now: Clock = systemClock): WorkoutSession {
  return mapExercise(
    s,
    sessionExerciseId,
    (e) => {
      const last = e.sets[e.sets.length - 1];
      return {
        ...e,
        sets: [...e.sets, { id: newId(), reps: last?.reps ?? null, weightKg: last?.weightKg ?? null, completed: false }],
      };
    },
    now,
  );
}

export function updateSet(
  s: WorkoutSession,
  sessionExerciseId: ID,
  setId: ID,
  patch: Partial<Omit<SetEntry, 'id'>>,
  now: Clock = systemClock,
): WorkoutSession {
  return mapExercise(
    s,
    sessionExerciseId,
    (e) => ({ ...e, sets: e.sets.map((set) => (set.id === setId ? { ...set, ...patch } : set)) }),
    now,
  );
}

export function deleteSet(s: WorkoutSession, sessionExerciseId: ID, setId: ID, now: Clock = systemClock): WorkoutSession {
  return mapExercise(s, sessionExerciseId, (e) => ({ ...e, sets: e.sets.filter((set) => set.id !== setId) }), now);
}

export function toggleSetCompleted(
  s: WorkoutSession,
  sessionExerciseId: ID,
  setId: ID,
  now: Clock = systemClock,
): WorkoutSession {
  return mapExercise(
    s,
    sessionExerciseId,
    (e) => ({ ...e, sets: e.sets.map((set) => (set.id === setId ? { ...set, completed: !set.completed } : set)) }),
    now,
  );
}

export function setExerciseNote(
  s: WorkoutSession,
  sessionExerciseId: ID,
  note: string,
  now: Clock = systemClock,
): WorkoutSession {
  return mapExercise(s, sessionExerciseId, (e) => ({ ...e, note: note || undefined }), now);
}

export function setSessionNote(s: WorkoutSession, note: string, now: Clock = systemClock): WorkoutSession {
  return touch({ ...s, note: note || undefined }, now);
}

export function renameSession(s: WorkoutSession, name: string, now: Clock = systemClock): WorkoutSession {
  return touch({ ...s, name }, now);
}

/** Sets with neither reps nor weight are dropped when a workout is finished. */
function isBlank(set: SetEntry): boolean {
  return set.reps == null && set.weightKg == null;
}

/**
 * Finishes a workout (FR-11, FR-12): records the end time, drops blank sets and
 * exercises left without sets. Uncompleted sets that have values are kept so the
 * user can still see and edit them; statistics only use completed sets.
 */
export function finishSession(s: WorkoutSession, now: Clock = systemClock): WorkoutSession {
  const t = now();
  const exercises = s.exercises
    .map((e) => ({ ...e, sets: e.sets.filter((set) => !isBlank(set)) }))
    .filter((e) => e.sets.length > 0);
  return { ...s, exercises, endedAt: Math.max(t, s.startedAt), updatedAt: t };
}

export function sessionDurationMs(s: WorkoutSession, now: number = Date.now()): number {
  return Math.max(0, (s.endedAt ?? now) - s.startedAt);
}

export function countCompletedSets(s: WorkoutSession): number {
  return s.exercises.reduce((n, e) => n + e.sets.filter((x) => x.completed).length, 0);
}

/** Formats a duration as "1 h 05 min" / "42 min" / "0 min". */
export function formatDuration(ms: number): string {
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}

/** Formats elapsed time as a clock, "1:05:09" or "5:09". */
export function formatClock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}
