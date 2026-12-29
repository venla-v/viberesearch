import { newId } from './ids';
import type { ID, TemplateExercise, WorkoutSession, WorkoutTemplate } from './types';
import { moveItem } from './workout';

type Clock = () => number;
const systemClock: Clock = () => Date.now();

export function createTemplate(name: string, exerciseIds: ID[] = [], now: Clock = systemClock): WorkoutTemplate {
  const t = now();
  return {
    id: newId(),
    name: name.trim(),
    exercises: exerciseIds.map((exerciseId) => ({ id: newId(), exerciseId, plannedSets: 3 })),
    createdAt: t,
    updatedAt: t,
  };
}

function touch(t: WorkoutTemplate, now: Clock): WorkoutTemplate {
  return { ...t, updatedAt: now() };
}

export function renameTemplate(t: WorkoutTemplate, name: string, now: Clock = systemClock): WorkoutTemplate {
  return touch({ ...t, name: name.trim() }, now);
}

export function addTemplateExercise(t: WorkoutTemplate, exerciseId: ID, now: Clock = systemClock): WorkoutTemplate {
  return touch({ ...t, exercises: [...t.exercises, { id: newId(), exerciseId, plannedSets: 3 }] }, now);
}

export function removeTemplateExercise(t: WorkoutTemplate, itemId: ID, now: Clock = systemClock): WorkoutTemplate {
  return touch({ ...t, exercises: t.exercises.filter((e) => e.id !== itemId) }, now);
}

export function moveTemplateExercise(t: WorkoutTemplate, from: number, to: number, now: Clock = systemClock): WorkoutTemplate {
  const exercises = moveItem(t.exercises, from, to);
  return exercises === t.exercises ? t : touch({ ...t, exercises }, now);
}

export function updateTemplateExercise(
  t: WorkoutTemplate,
  itemId: ID,
  patch: Partial<Omit<TemplateExercise, 'id' | 'exerciseId'>>,
  now: Clock = systemClock,
): WorkoutTemplate {
  return touch({ ...t, exercises: t.exercises.map((e) => (e.id === itemId ? { ...e, ...patch } : e)) }, now);
}

export function duplicateTemplate(t: WorkoutTemplate, copyName: string, now: Clock = systemClock): WorkoutTemplate {
  const ts = now();
  return {
    id: newId(),
    name: copyName,
    exercises: t.exercises.map((e) => ({ ...e, id: newId() })),
    createdAt: ts,
    updatedAt: ts,
  };
}

/** Turns a (finished or in-progress) workout into a reusable template (FR-14). */
export function templateFromSession(s: WorkoutSession, name: string, now: Clock = systemClock): WorkoutTemplate {
  const ts = now();
  return {
    id: newId(),
    name: name.trim(),
    exercises: s.exercises.map((e) => {
      const done = e.sets.filter((x) => x.reps != null || x.weightKg != null);
      const last = done[done.length - 1];
      return {
        id: newId(),
        exerciseId: e.exerciseId,
        plannedSets: Math.max(1, e.sets.length),
        targetReps: last?.reps ?? undefined,
        targetWeightKg: last?.weightKg ?? undefined,
      };
    }),
    createdAt: ts,
    updatedAt: ts,
  };
}

export function validateTemplateName(name: string): 'empty' | 'tooLong' | null {
  const n = name.trim();
  if (!n) return 'empty';
  if (n.length > 60) return 'tooLong';
  return null;
}
