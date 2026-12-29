import { newId } from './id';
import { moveItem } from './workout';
import type { ID, TemplateExercise, WorkoutSession, WorkoutTemplate } from './types';

/** Pure template operations (FR-3..FR-6, FR-14). */

export function createTemplate(name: string, now: number): WorkoutTemplate {
  return { id: newId(), name: name.trim() || 'New template', exercises: [], createdAt: now, updatedAt: now };
}

export function renameTemplate(t: WorkoutTemplate, name: string, now: number): WorkoutTemplate {
  return { ...t, name, updatedAt: now };
}

export function addTemplateExercise(t: WorkoutTemplate, exerciseId: ID, now: number): WorkoutTemplate {
  const row: TemplateExercise = { id: newId(), exerciseId, plannedSets: 3 };
  return { ...t, exercises: [...t.exercises, row], updatedAt: now };
}

export function removeTemplateExercise(t: WorkoutTemplate, rowId: ID, now: number): WorkoutTemplate {
  return { ...t, exercises: t.exercises.filter((e) => e.id !== rowId), updatedAt: now };
}

export function moveTemplateExercise(t: WorkoutTemplate, rowId: ID, delta: number, now: number): WorkoutTemplate {
  const i = t.exercises.findIndex((e) => e.id === rowId);
  const moved = moveItem(t.exercises, i, i + delta);
  return moved === t.exercises ? t : { ...t, exercises: moved, updatedAt: now };
}

export function updateTemplateExercise(
  t: WorkoutTemplate,
  rowId: ID,
  patch: Partial<Omit<TemplateExercise, 'id' | 'exerciseId'>>,
  now: number,
): WorkoutTemplate {
  return {
    ...t,
    exercises: t.exercises.map((e) => (e.id === rowId ? { ...e, ...patch } : e)),
    updatedAt: now,
  };
}

export function duplicateTemplate(t: WorkoutTemplate, now: number, copySuffix = ' (copy)'): WorkoutTemplate {
  return {
    id: newId(),
    name: t.name + copySuffix,
    exercises: t.exercises.map((e) => ({ ...e, id: newId() })),
    createdAt: now,
    updatedAt: now,
  };
}

/** FR-14: build a template from a session (planned sets = number of sets logged, targets from the last set). */
export function templateFromSession(s: WorkoutSession, name: string, now: number): WorkoutTemplate {
  return {
    id: newId(),
    name: name.trim() || s.name,
    exercises: s.exercises.map((e) => {
      const last = e.sets[e.sets.length - 1];
      return {
        id: newId(),
        exerciseId: e.exerciseId,
        plannedSets: Math.max(1, e.sets.length),
        targetReps: last && last.reps > 0 ? last.reps : undefined,
        targetWeightKg: last && last.weightKg > 0 ? last.weightKg : undefined,
      };
    }),
    createdAt: now,
    updatedAt: now,
  };
}
