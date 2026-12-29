import type { Equipment, Exercise, MuscleGroup } from './types';

/**
 * Built-in exercise library (FR-1): the most popular 2–5 exercises per muscle group, names only.
 * IDs are stable and never change, because history and templates reference them.
 * To update the library (NFR-33), add entries here; never reuse or rename an existing ID.
 */
const LIBRARY: Array<[id: string, name: string, group: MuscleGroup, equipment: Equipment]> = [
  ['bi-bench-press', 'Bench Press', 'chest', 'barbell'],
  ['bi-incline-db-press', 'Incline Dumbbell Press', 'chest', 'dumbbell'],
  ['bi-chest-fly', 'Chest Fly', 'chest', 'machine'],
  ['bi-push-up', 'Push-up', 'chest', 'bodyweight'],

  ['bi-deadlift', 'Deadlift', 'back', 'barbell'],
  ['bi-pull-up', 'Pull-up', 'back', 'bodyweight'],
  ['bi-barbell-row', 'Barbell Row', 'back', 'barbell'],
  ['bi-lat-pulldown', 'Lat Pulldown', 'back', 'cable'],
  ['bi-seated-cable-row', 'Seated Cable Row', 'back', 'cable'],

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

  ['bi-squat', 'Squat', 'quads', 'barbell'],
  ['bi-leg-press', 'Leg Press', 'quads', 'machine'],
  ['bi-leg-extension', 'Leg Extension', 'quads', 'machine'],
  ['bi-lunge', 'Lunge', 'quads', 'dumbbell'],

  ['bi-romanian-deadlift', 'Romanian Deadlift', 'hamstrings', 'barbell'],
  ['bi-leg-curl', 'Leg Curl', 'hamstrings', 'machine'],

  ['bi-hip-thrust', 'Hip Thrust', 'glutes', 'barbell'],
  ['bi-bulgarian-split-squat', 'Bulgarian Split Squat', 'glutes', 'dumbbell'],

  ['bi-standing-calf-raise', 'Standing Calf Raise', 'calves', 'machine'],
  ['bi-seated-calf-raise', 'Seated Calf Raise', 'calves', 'machine'],

  ['bi-plank', 'Plank', 'core', 'bodyweight'],
  ['bi-hanging-leg-raise', 'Hanging Leg Raise', 'core', 'bodyweight'],
  ['bi-cable-crunch', 'Cable Crunch', 'core', 'cable'],
];

export const BUILT_IN_EXERCISES: Exercise[] = LIBRARY.map(([id, name, muscleGroup, equipment]) => ({
  id,
  name,
  muscleGroup,
  equipment,
  isCustom: false,
}));

/** Case- and accent-insensitive search by name, optional muscle-group filter (FR-1). */
export function filterExercises(
  exercises: Exercise[],
  query: string,
  muscleGroup: MuscleGroup | null,
): Exercise[] {
  const q = normalize(query.trim());
  return exercises
    .filter((e) => (muscleGroup ? e.muscleGroup === muscleGroup : true))
    .filter((e) => (q ? normalize(e.name).includes(q) : true))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}
