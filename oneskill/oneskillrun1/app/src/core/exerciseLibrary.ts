import type { Exercise, MuscleGroup } from './types';

/**
 * Built-in exercise library: the most popular 2–5 exercises per muscle group (FR-1).
 * Ids are stable ("bi-…") so that history keeps pointing at them across app updates
 * and devices. The list is plain data and can be extended without code changes (NFR-33).
 */
const BUILT_IN: [id: string, name: string, group: MuscleGroup, equipment: string][] = [
  ['bi-bench-press', 'Bench Press', 'chest', 'barbell'],
  ['bi-incline-db-press', 'Incline Dumbbell Press', 'chest', 'dumbbell'],
  ['bi-push-up', 'Push-up', 'chest', 'bodyweight'],
  ['bi-chest-fly', 'Cable Chest Fly', 'chest', 'cable'],
  ['bi-deadlift', 'Deadlift', 'back', 'barbell'],
  ['bi-pull-up', 'Pull-up', 'back', 'bodyweight'],
  ['bi-barbell-row', 'Barbell Row', 'back', 'barbell'],
  ['bi-lat-pulldown', 'Lat Pulldown', 'back', 'cable'],
  ['bi-seated-cable-row', 'Seated Cable Row', 'back', 'cable'],
  ['bi-overhead-press', 'Overhead Press', 'shoulders', 'barbell'],
  ['bi-lateral-raise', 'Lateral Raise', 'shoulders', 'dumbbell'],
  ['bi-db-shoulder-press', 'Dumbbell Shoulder Press', 'shoulders', 'dumbbell'],
  ['bi-face-pull', 'Face Pull', 'shoulders', 'cable'],
  ['bi-barbell-curl', 'Barbell Curl', 'biceps', 'barbell'],
  ['bi-db-curl', 'Dumbbell Curl', 'biceps', 'dumbbell'],
  ['bi-hammer-curl', 'Hammer Curl', 'biceps', 'dumbbell'],
  ['bi-triceps-pushdown', 'Triceps Pushdown', 'triceps', 'cable'],
  ['bi-skull-crusher', 'Skull Crusher', 'triceps', 'barbell'],
  ['bi-dip', 'Dip', 'triceps', 'bodyweight'],
  ['bi-squat', 'Back Squat', 'legs', 'barbell'],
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

export const BUILT_IN_EXERCISES: Exercise[] = BUILT_IN.map(([id, name, muscleGroup, equipment]) => ({
  id,
  name,
  muscleGroup,
  equipment,
  builtIn: true,
  updatedAt: 0,
}));

/** Normalises text for search: lowercase, no diacritics, no punctuation. */
function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Searches by name (every query word must match the start of some name word or a substring) and filters by muscle group. */
export function searchExercises(
  exercises: Exercise[],
  query: string,
  muscleGroup?: MuscleGroup | null,
): Exercise[] {
  const words = norm(query).split(' ').filter(Boolean);
  return exercises
    .filter((e) => !e.deleted)
    .filter((e) => !muscleGroup || e.muscleGroup === muscleGroup)
    .filter((e) => {
      const n = norm(e.name);
      return words.every((w) => n.includes(w));
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function isDuplicateExerciseName(exercises: Exercise[], name: string): boolean {
  const n = norm(name);
  return exercises.some((e) => !e.deleted && norm(e.name) === n);
}
