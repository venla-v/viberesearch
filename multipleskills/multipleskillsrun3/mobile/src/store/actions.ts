// User-facing operations on the store.
import { uid, type MuscleGroup, type Template, type Workout } from '@/lib/types';
import { finishWorkout, startWorkout, templateFromWorkout } from '@/lib/workout';
import { getState, live, put, remove, setState } from './store';

const history = () => live(getState().workouts);

export function beginWorkout(templateId?: string): Workout {
  const s = getState();
  if (s.active) return s.active;
  const w = startWorkout(history(), Date.now(), templateId ? s.templates[templateId] : undefined);
  setState((st) => ({ ...st, active: w }));
  return w;
}

export function updateActive(fn: (w: Workout) => Workout) {
  setState((s) => (s.active ? { ...s, active: { ...fn(s.active), updatedAt: Date.now() } } : s));
}

export function finishActive(): Workout | null {
  const a = getState().active;
  if (!a) return null;
  const w = put('workout', finishWorkout(a, Date.now()));
  setState((s) => ({ ...s, active: null }));
  return w;
}

export const discardActive = () => setState((s) => ({ ...s, active: null }));

export const saveWorkout = (w: Workout) => put('workout', w);
export const deleteWorkout = (id: string) => remove('workout', id);

export function newTemplate(): Template {
  return put('template', { id: uid(), name: '', exercises: [], updatedAt: 0 });
}
export const saveTemplate = (t: Template) => put('template', t);
export const deleteTemplate = (id: string) => remove('template', id); // past workouts keep their own copy (TR-10)
export function duplicateTemplate(id: string, suffix: string) {
  const t = getState().templates[id];
  return put('template', { ...t, id: uid(), name: `${t.name} ${suffix}`, updatedAt: 0 });
}
export const saveWorkoutAsTemplate = (w: Workout, name: string) => put('template', templateFromWorkout(w, name, 0));

export function addCustomExercise(name: string, muscle: MuscleGroup, equipment: string) {
  return put('exercise', { id: uid(), name: name.trim(), muscle, equipment: equipment.trim(), custom: true, updatedAt: 0 });
}

export function addBodyweight(date: string, kg: number) {
  return put('bodyweight', { id: uid(), date, weight: kg, updatedAt: 0 });
}
export const deleteBodyweight = (id: string) => remove('bodyweight', id);
