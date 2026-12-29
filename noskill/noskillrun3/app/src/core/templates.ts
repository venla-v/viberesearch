// Pure operations for workout templates (FR-3..FR-6).

import { newId } from './ids';
import type { Template, TemplateExercise } from './types';

export function createTemplate(name: string, now: number): Template {
  return { id: newId(), name: name.trim(), exercises: [], createdAt: now, updatedAt: now };
}

export function renameTemplate(t: Template, name: string, now: number): Template {
  return { ...t, name, updatedAt: now };
}

export function addTemplateExercise(t: Template, exerciseId: string, now: number, plannedSets = 3): Template {
  const te: TemplateExercise = { id: newId(), exerciseId, plannedSets, targetReps: null, targetWeight: null };
  return { ...t, exercises: [...t.exercises, te], updatedAt: now };
}

export function removeTemplateExercise(t: Template, templateExerciseId: string, now: number): Template {
  return { ...t, exercises: t.exercises.filter((e) => e.id !== templateExerciseId), updatedAt: now };
}

export function moveTemplateExercise(t: Template, templateExerciseId: string, delta: number, now: number): Template {
  const from = t.exercises.findIndex((e) => e.id === templateExerciseId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= t.exercises.length) return t;
  const ex = t.exercises.slice();
  const [item] = ex.splice(from, 1);
  ex.splice(to, 0, item as TemplateExercise);
  return { ...t, exercises: ex, updatedAt: now };
}

export function updateTemplateExercise(
  t: Template,
  templateExerciseId: string,
  patch: Partial<Pick<TemplateExercise, 'plannedSets' | 'targetReps' | 'targetWeight'>>,
  now: number,
): Template {
  const clean = { ...patch };
  if (clean.plannedSets !== undefined) clean.plannedSets = Math.max(1, Math.min(20, Math.round(clean.plannedSets)));
  return {
    ...t,
    exercises: t.exercises.map((e) => (e.id === templateExerciseId ? { ...e, ...clean } : e)),
    updatedAt: now,
  };
}

export function duplicateTemplate(t: Template, now: number, copySuffix = ' (copy)'): Template {
  return {
    ...t,
    id: newId(),
    name: `${t.name}${copySuffix}`,
    exercises: t.exercises.map((e) => ({ ...e, id: newId() })),
    createdAt: now,
    updatedAt: now,
  };
}

export function sortedTemplates(templates: Record<string, Template>): Template[] {
  return Object.values(templates).sort((a, b) => a.name.localeCompare(b.name));
}
