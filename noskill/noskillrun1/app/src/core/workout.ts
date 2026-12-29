import { lastPerformance, prefillSets, type PrefillTarget } from './history';
import type { SetEntry, Workout, WorkoutExercise, WorkoutTemplate, TemplateExercise } from './types';

/**
 * Pure, immutable operations on workouts and templates. The store calls these
 * and persists the result, so all logging rules are testable without UI.
 */

export interface Ctx {
  now: number;
  newId: () => string;
}

// ---------- generic list helpers ----------

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return list;
  const copy = list.slice();
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

// ---------- starting a workout (FR-7) ----------

export function startEmptyWorkout(ctx: Ctx, name = 'Workout'): Workout {
  return {
    id: ctx.newId(),
    name,
    templateId: null,
    startedAt: ctx.now,
    endedAt: null,
    durationSec: null,
    exercises: [],
    updatedAt: ctx.now,
  };
}

export function startWorkoutFromTemplate(ctx: Ctx, template: WorkoutTemplate, history: Workout[]): Workout {
  const w = startEmptyWorkout(ctx, template.name);
  w.templateId = template.id;
  w.exercises = template.exercises.map((te) => buildWorkoutExercise(ctx, te.exerciseId, history, te));
  return w;
}

export function buildWorkoutExercise(
  ctx: Ctx,
  exerciseId: string,
  history: Workout[],
  target?: PrefillTarget,
): WorkoutExercise {
  const prev = lastPerformance(history, exerciseId);
  return { key: ctx.newId(), exerciseId, sets: prefillSets(prev, target, ctx.newId) };
}

// ---------- editing exercises in a workout (FR-8) ----------

function touch(w: Workout, ctx: Ctx, exercises: WorkoutExercise[]): Workout {
  return { ...w, exercises, updatedAt: ctx.now };
}

export function addExercise(w: Workout, ctx: Ctx, exerciseId: string, history: Workout[]): Workout {
  const others = history.filter((h) => h.id !== w.id);
  return touch(w, ctx, [...w.exercises, buildWorkoutExercise(ctx, exerciseId, others)]);
}

export function removeExercise(w: Workout, ctx: Ctx, key: string): Workout {
  return touch(w, ctx, w.exercises.filter((e) => e.key !== key));
}

export function moveExercise(w: Workout, ctx: Ctx, key: string, delta: number): Workout {
  const i = w.exercises.findIndex((e) => e.key === key);
  if (i < 0) return w;
  const moved = moveItem(w.exercises, i, i + delta);
  return moved === w.exercises ? w : touch(w, ctx, moved);
}

export function setExerciseNote(w: Workout, ctx: Ctx, key: string, note: string): Workout {
  return touch(
    w,
    ctx,
    w.exercises.map((e) => (e.key === key ? { ...e, note } : e)),
  );
}

// ---------- logging sets (FR-9, FR-10) ----------

function mapExercise(w: Workout, ctx: Ctx, key: string, fn: (e: WorkoutExercise) => WorkoutExercise): Workout {
  let found = false;
  const exercises = w.exercises.map((e) => {
    if (e.key !== key) return e;
    found = true;
    return fn(e);
  });
  return found ? touch(w, ctx, exercises) : w;
}

/** Adds a set copying the values of the last set (fast logging, NFR-1). */
export function addSet(w: Workout, ctx: Ctx, key: string): Workout {
  return mapExercise(w, ctx, key, (e) => {
    const last = e.sets[e.sets.length - 1];
    const set: SetEntry = {
      id: ctx.newId(),
      reps: last?.reps ?? null,
      weight: last?.weight ?? null,
      completed: false,
    };
    return { ...e, sets: [...e.sets, set] };
  });
}

export function updateSet(
  w: Workout,
  ctx: Ctx,
  key: string,
  setId: string,
  patch: Partial<Pick<SetEntry, 'reps' | 'weight' | 'completed'>>,
): Workout {
  for (const k of ['reps', 'weight'] as const) {
    const v = patch[k];
    if (v != null && (!Number.isFinite(v) || v < 0)) throw new Error(`Invalid ${k}`);
  }
  if (patch.reps != null && !Number.isInteger(patch.reps)) throw new Error('Reps must be a whole number');
  return mapExercise(w, ctx, key, (e) => ({
    ...e,
    sets: e.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)),
  }));
}

export function toggleSetCompleted(w: Workout, ctx: Ctx, key: string, setId: string): Workout {
  const set = w.exercises.find((e) => e.key === key)?.sets.find((s) => s.id === setId);
  if (!set) return w;
  return updateSet(w, ctx, key, setId, { completed: !set.completed });
}

export function deleteSet(w: Workout, ctx: Ctx, key: string, setId: string): Workout {
  return mapExercise(w, ctx, key, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) }));
}

/** Re-insert a deleted set at its old position (undo, NFR-5). */
export function restoreSet(w: Workout, ctx: Ctx, key: string, set: SetEntry, index: number): Workout {
  return mapExercise(w, ctx, key, (e) => {
    const sets = e.sets.slice();
    sets.splice(Math.min(Math.max(index, 0), sets.length), 0, set);
    return { ...e, sets };
  });
}

// ---------- finishing (FR-11, FR-12) ----------

export interface FinishOptions {
  /** Drop sets with no reps and no weight. Default true. */
  dropEmptySets?: boolean;
}

export function finishWorkout(w: Workout, ctx: Ctx, opts: FinishOptions = {}): Workout {
  const drop = opts.dropEmptySets ?? true;
  const endedAt = Math.max(ctx.now, w.startedAt);
  const exercises = drop
    ? w.exercises
        .map((e) => ({ ...e, sets: e.sets.filter((s) => s.reps != null || s.weight != null) }))
        .filter((e) => e.sets.length > 0 || (e.note ?? '').trim() !== '')
    : w.exercises;
  return {
    ...w,
    exercises,
    endedAt,
    durationSec: Math.round((endedAt - w.startedAt) / 1000),
    updatedAt: ctx.now,
  };
}

/** Elapsed seconds of a running workout. */
export function elapsedSec(w: Workout, now: number): number {
  return Math.max(0, Math.floor(((w.endedAt ?? now) - w.startedAt) / 1000));
}

/** When editing a past workout's times, keep duration consistent. */
export function setWorkoutTimes(w: Workout, ctx: Ctx, startedAt: number, endedAt: number): Workout {
  if (endedAt < startedAt) throw new Error('End time must be after start time');
  return { ...w, startedAt, endedAt, durationSec: Math.round((endedAt - startedAt) / 1000), updatedAt: ctx.now };
}

export function workoutSummary(w: Workout): { exercises: number; sets: number; reps: number; volumeKg: number } {
  let sets = 0;
  let reps = 0;
  let volumeKg = 0;
  for (const e of w.exercises) {
    for (const s of e.sets) {
      if (s.reps == null && s.weight == null) continue;
      sets++;
      reps += s.reps ?? 0;
      volumeKg += (s.reps ?? 0) * (s.weight ?? 0);
    }
  }
  return { exercises: w.exercises.length, sets, reps, volumeKg };
}

// ---------- templates (FR-3 … FR-6, FR-14) ----------

export function createTemplate(ctx: Ctx, name: string, exerciseIds: string[] = []): WorkoutTemplate {
  const n = name.trim();
  if (!n) throw new Error('Template name is required');
  return {
    id: ctx.newId(),
    name: n,
    exercises: exerciseIds.map((exerciseId) => ({ key: ctx.newId(), exerciseId })),
    updatedAt: ctx.now,
  };
}

function touchT(t: WorkoutTemplate, ctx: Ctx, exercises: TemplateExercise[]): WorkoutTemplate {
  return { ...t, exercises, updatedAt: ctx.now };
}

export function renameTemplate(t: WorkoutTemplate, ctx: Ctx, name: string): WorkoutTemplate {
  const n = name.trim();
  if (!n) throw new Error('Template name is required');
  return { ...t, name: n, updatedAt: ctx.now };
}

export function templateAddExercise(t: WorkoutTemplate, ctx: Ctx, exerciseId: string): WorkoutTemplate {
  return touchT(t, ctx, [...t.exercises, { key: ctx.newId(), exerciseId }]);
}

export function templateRemoveExercise(t: WorkoutTemplate, ctx: Ctx, key: string): WorkoutTemplate {
  return touchT(t, ctx, t.exercises.filter((e) => e.key !== key));
}

export function templateMoveExercise(t: WorkoutTemplate, ctx: Ctx, key: string, delta: number): WorkoutTemplate {
  const i = t.exercises.findIndex((e) => e.key === key);
  if (i < 0) return t;
  const moved = moveItem(t.exercises, i, i + delta);
  return moved === t.exercises ? t : touchT(t, ctx, moved);
}

export function templateSetPlan(
  t: WorkoutTemplate,
  ctx: Ctx,
  key: string,
  plan: Pick<TemplateExercise, 'plannedSets' | 'targetReps' | 'targetWeight'>,
): WorkoutTemplate {
  return touchT(
    t,
    ctx,
    t.exercises.map((e) => (e.key === key ? { ...e, ...plan } : e)),
  );
}

export function duplicateTemplate(t: WorkoutTemplate, ctx: Ctx, existingNames: string[]): WorkoutTemplate {
  let name = `${t.name} (copy)`;
  let i = 2;
  while (existingNames.includes(name)) name = `${t.name} (copy ${i++})`;
  return {
    id: ctx.newId(),
    name,
    exercises: t.exercises.map((e) => ({ ...e, key: ctx.newId() })),
    updatedAt: ctx.now,
  };
}

/** FR-14: template from a workout, keeping order and set counts as the plan. */
export function templateFromWorkout(w: Workout, ctx: Ctx, name: string): WorkoutTemplate {
  const t = createTemplate(ctx, name);
  t.exercises = w.exercises.map((e) => ({
    key: ctx.newId(),
    exerciseId: e.exerciseId,
    plannedSets: e.sets.length > 0 ? e.sets.length : undefined,
  }));
  return t;
}
