import type { Equipment, Exercise, MuscleGroup } from './types';

/**
 * Built-in exercise library (FR-1): 2–5 of the most popular exercises per muscle group,
 * name only. Ids are stable ("bi-…") so they never need syncing and history keeps
 * pointing at them across devices. To update the library (NFR-33) edit this list;
 * never reuse or change an existing id.
 */
const RAW: [id: string, name: string, group: MuscleGroup, equipment: Equipment][] = [
  ['bi-bench-press', 'Bench Press', 'chest', 'barbell'],
  ['bi-incline-db-press', 'Incline Dumbbell Press', 'chest', 'dumbbell'],
  ['bi-push-up', 'Push-up', 'chest', 'bodyweight'],
  ['bi-chest-fly', 'Chest Fly', 'chest', 'machine'],

  ['bi-deadlift', 'Deadlift', 'back', 'barbell'],
  ['bi-pull-up', 'Pull-up', 'back', 'bodyweight'],
  ['bi-barbell-row', 'Barbell Row', 'back', 'barbell'],
  ['bi-lat-pulldown', 'Lat Pulldown', 'back', 'cable'],
  ['bi-seated-row', 'Seated Cable Row', 'back', 'cable'],

  ['bi-overhead-press', 'Overhead Press', 'shoulders', 'barbell'],
  ['bi-db-shoulder-press', 'Dumbbell Shoulder Press', 'shoulders', 'dumbbell'],
  ['bi-lateral-raise', 'Lateral Raise', 'shoulders', 'dumbbell'],
  ['bi-face-pull', 'Face Pull', 'shoulders', 'cable'],

  ['bi-barbell-curl', 'Barbell Curl', 'biceps', 'barbell'],
  ['bi-db-curl', 'Dumbbell Curl', 'biceps', 'dumbbell'],
  ['bi-hammer-curl', 'Hammer Curl', 'biceps', 'dumbbell'],

  ['bi-triceps-pushdown', 'Triceps Pushdown', 'triceps', 'cable'],
  ['bi-skull-crusher', 'Skull Crusher', 'triceps', 'barbell'],
  ['bi-dip', 'Dip', 'triceps', 'bodyweight'],

  ['bi-squat', 'Squat', 'legs', 'barbell'],
  ['bi-leg-press', 'Leg Press', 'legs', 'machine'],
  ['bi-romanian-deadlift', 'Romanian Deadlift', 'legs', 'barbell'],
  ['bi-leg-curl', 'Leg Curl', 'legs', 'machine'],
  ['bi-leg-extension', 'Leg Extension', 'legs', 'machine'],

  ['bi-hip-thrust', 'Hip Thrust', 'glutes', 'barbell'],
  ['bi-bulgarian-split-squat', 'Bulgarian Split Squat', 'glutes', 'dumbbell'],
  ['bi-glute-bridge', 'Glute Bridge', 'glutes', 'bodyweight'],

  ['bi-plank', 'Plank', 'core', 'bodyweight'],
  ['bi-hanging-leg-raise', 'Hanging Leg Raise', 'core', 'bodyweight'],
  ['bi-cable-crunch', 'Cable Crunch', 'core', 'cable'],
];

export const BUILT_IN_EXERCISES: Exercise[] = RAW.map(([id, name, muscleGroup, equipment]) => ({
  id,
  name,
  muscleGroup,
  equipment,
  builtIn: true,
  updatedAt: 0,
}));

/** Case- and accent-insensitive search by name, optional muscle-group filter, sorted by name. */
export function searchExercises(
  exercises: Exercise[],
  query: string,
  group: MuscleGroup | null = null,
): Exercise[] {
  const q = normalize(query.trim());
  return exercises
    .filter((e) => !e.deletedAt)
    .filter((e) => (group ? e.muscleGroup === group : true))
    .filter((e) => (q ? normalize(e.name).includes(q) : true))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function isDuplicateExerciseName(exercises: Exercise[], name: string): boolean {
  const n = normalize(name.trim());
  return exercises.some((e) => !e.deletedAt && normalize(e.name) === n);
}
