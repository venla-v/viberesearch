import type { Exercise, MuscleGroup } from './types';

/**
 * Built-in exercise library (FR-1): the most popular 2–5 exercises per muscle
 * group, names only. IDs are stable ("bi-" prefix = built-in) so history keeps
 * working when the library is updated (NFR-33). To change the library, edit
 * this list; never reuse an old ID for a different movement.
 */
const LIBRARY: Array<[string, string, MuscleGroup, string]> = [
  ['bi-bench-press', 'Bench Press', 'chest', 'barbell'],
  ['bi-incline-bench-press', 'Incline Bench Press', 'chest', 'barbell'],
  ['bi-db-bench-press', 'Dumbbell Bench Press', 'chest', 'dumbbell'],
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
  ['bi-overhead-triceps-ext', 'Overhead Triceps Extension', 'triceps', 'dumbbell'],

  ['bi-squat', 'Squat', 'quads', 'barbell'],
  ['bi-leg-press', 'Leg Press', 'quads', 'machine'],
  ['bi-leg-extension', 'Leg Extension', 'quads', 'machine'],
  ['bi-lunge', 'Lunge', 'quads', 'dumbbell'],

  ['bi-romanian-deadlift', 'Romanian Deadlift', 'hamstrings', 'barbell'],
  ['bi-leg-curl', 'Leg Curl', 'hamstrings', 'machine'],

  ['bi-hip-thrust', 'Hip Thrust', 'glutes', 'barbell'],
  ['bi-bulgarian-split-squat', 'Bulgarian Split Squat', 'glutes', 'dumbbell'],
  ['bi-glute-bridge', 'Glute Bridge', 'glutes', 'bodyweight'],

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
  builtIn: true,
  updatedAt: 0,
}));

/** Normalise for case/diacritic-insensitive search. */
export function normalizeName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** FR-1: search by name and filter by muscle group. Results sorted by name. */
export function searchExercises(
  exercises: Exercise[],
  query: string,
  muscleGroup?: MuscleGroup | null,
): Exercise[] {
  const q = normalizeName(query);
  const terms = q ? q.split(' ') : [];
  return exercises
    .filter((e) => !e.deletedAt)
    .filter((e) => !muscleGroup || e.muscleGroup === muscleGroup)
    .filter((e) => {
      if (terms.length === 0) return true;
      const n = normalizeName(e.name);
      return terms.every((t) => n.includes(t));
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export class DuplicateExerciseError extends Error {}

/** FR-2: validate a custom exercise name against the existing library. */
export function validateCustomExerciseName(exercises: Exercise[], name: string): string {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  if (!trimmed) throw new Error('Name is required');
  if (trimmed.length > 60) throw new Error('Name is too long');
  const n = normalizeName(trimmed);
  if (exercises.some((e) => !e.deletedAt && normalizeName(e.name) === n)) {
    throw new DuplicateExerciseError('An exercise with this name already exists');
  }
  return trimmed;
}
