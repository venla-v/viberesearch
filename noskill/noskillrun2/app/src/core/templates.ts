import { uid } from './ids';
import { moveItem } from './workout';
import type { Template, TemplateExercise } from './types';

export function createTemplate(name: string, now: number): Template {
  return { id: uid(), name: name.trim(), exercises: [], createdAt: now, updatedAt: now };
}

export function addTemplateExercise(t: Template, exerciseId: string, plannedSets = 3): Template {
  return { ...t, exercises: [...t.exercises, { id: uid(), exerciseId, plannedSets }] };
}

export function removeTemplateExercise(t: Template, rowId: string): Template {
  return { ...t, exercises: t.exercises.filter((e) => e.id !== rowId) };
}

export function moveTemplateExercise(t: Template, rowId: string, delta: number): Template {
  const i = t.exercises.findIndex((e) => e.id === rowId);
  return { ...t, exercises: moveItem(t.exercises, i, i + delta) };
}

export function updateTemplateExercise(t: Template, rowId: string, patch: Partial<Omit<TemplateExercise, 'id'>>): Template {
  return { ...t, exercises: t.exercises.map((e) => (e.id === rowId ? { ...e, ...patch } : e)) };
}

export function duplicateTemplate(t: Template, now: number, copySuffix = '(copy)'): Template {
  return {
    ...t,
    id: uid(),
    name: `${t.name} ${copySuffix}`,
    exercises: t.exercises.map((e) => ({ ...e, id: uid() })),
    createdAt: now,
    updatedAt: now,
    deleted: false,
  };
}

export function liveTemplates(templates: Record<string, Template>): Template[] {
  return Object.values(templates)
    .filter((t) => !t.deleted)
    .sort((a, b) => a.name.localeCompare(b.name));
}
