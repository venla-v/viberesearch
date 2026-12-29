import type { Equipment, Exercise, MuscleGroup } from './types';
import { MUSCLE_GROUPS } from './types';

// Built-in library: 2–5 of the most popular exercises per muscle group (FR-1).
// IDs are stable strings so history keeps working when names change. To update
// the library (NFR-33), edit this list; never reuse or change an existing id.
const BUILT_IN_DEFS: [id: string, name: string, group: MuscleGroup, equipment: Equipment][] = [
  ['bi-bench-press', 'Bench Press', 'chest', 'barbell'],
  ['bi-incline-bench-press', 'Incline Bench Press', 'chest', 'barbell'],
  ['bi-dumbbell-bench-press', 'Dumbbell Bench Press', 'chest', 'dumbbell'],
  ['bi-push-up', 'Push-Up', 'chest', 'bodyweight'],
  ['bi-chest-fly', 'Chest Fly', 'chest', 'machine'],

  ['bi-deadlift', 'Deadlift', 'back', 'barbell'],
  ['bi-pull-up', 'Pull-Up', 'back', 'bodyweight'],
  ['bi-barbell-row', 'Barbell Row', 'back', 'barbell'],
  ['bi-lat-pulldown', 'Lat Pulldown', 'back', 'cable'],
  ['bi-seated-cable-row', 'Seated Cable Row', 'back', 'cable'],

  ['bi-overhead-press', 'Overhead Press', 'shoulders', 'barbell'],
  ['bi-dumbbell-shoulder-press', 'Dumbbell Shoulder Press', 'shoulders', 'dumbbell'],
  ['bi-lateral-raise', 'Lateral Raise', 'shoulders', 'dumbbell'],
  ['bi-face-pull', 'Face Pull', 'shoulders', 'cable'],

  ['bi-barbell-curl', 'Barbell Curl', 'biceps', 'barbell'],
  ['bi-dumbbell-curl', 'Dumbbell Curl', 'biceps', 'dumbbell'],
  ['bi-hammer-curl', 'Hammer Curl', 'biceps', 'dumbbell'],

  ['bi-triceps-pushdown', 'Triceps Pushdown', 'triceps', 'cable'],
  ['bi-skull-crusher', 'Skull Crusher', 'triceps', 'barbell'],
  ['bi-dips', 'Dips', 'triceps', 'bodyweight'],
  ['bi-overhead-triceps-extension', 'Overhead Triceps Extension', 'triceps', 'dumbbell'],

  ['bi-squat', 'Squat', 'legs', 'barbell'],
  ['bi-leg-press', 'Leg Press', 'legs', 'machine'],
  ['bi-romanian-deadlift', 'Romanian Deadlift', 'legs', 'barbell'],
  ['bi-leg-extension', 'Leg Extension', 'legs', 'machine'],
  ['bi-leg-curl', 'Leg Curl', 'legs', 'machine'],

  ['bi-hip-thrust', 'Hip Thrust', 'glutes', 'barbell'],
  ['bi-bulgarian-split-squat', 'Bulgarian Split Squat', 'glutes', 'dumbbell'],
  ['bi-walking-lunge', 'Walking Lunge', 'glutes', 'dumbbell'],

  ['bi-standing-calf-raise', 'Standing Calf Raise', 'calves', 'machine'],
  ['bi-seated-calf-raise', 'Seated Calf Raise', 'calves', 'machine'],

  ['bi-plank', 'Plank', 'core', 'bodyweight'],
  ['bi-hanging-leg-raise', 'Hanging Leg Raise', 'core', 'bodyweight'],
  ['bi-cable-crunch', 'Cable Crunch', 'core', 'cable'],
];

export const BUILT_IN_EXERCISES: Exercise[] = BUILT_IN_DEFS.map(([id, name, muscleGroup, equipment]) => ({
  id,
  name,
  muscleGroup,
  equipment,
  builtIn: true,
  updatedAt: 0,
}));

const BUILT_IN_BY_ID: Record<string, Exercise> = Object.fromEntries(BUILT_IN_EXERCISES.map((e) => [e.id, e]));

export function getBuiltInExercise(id: string): Exercise | undefined {
  return BUILT_IN_BY_ID[id];
}

/** All exercises (built-in + custom), sorted by name. Archived custom ones are excluded unless requested. */
export function allExercises(custom: Record<string, Exercise>, includeArchived = false): Exercise[] {
  const list = [...BUILT_IN_EXERCISES, ...Object.values(custom).filter((e) => includeArchived || !e.archived)];
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

export function findExercise(custom: Record<string, Exercise>, id: string): Exercise | undefined {
  return BUILT_IN_BY_ID[id] ?? custom[id];
}

function normalise(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Search by name (all words must match, order-independent) and filter by muscle group. */
export function searchExercises(exercises: Exercise[], query: string, muscleGroup: MuscleGroup | null): Exercise[] {
  const words = normalise(query).split(' ').filter(Boolean);
  return exercises.filter((e) => {
    if (muscleGroup && e.muscleGroup !== muscleGroup) return false;
    if (words.length === 0) return true;
    const name = normalise(e.name);
    return words.every((w) => name.includes(w));
  });
}

export function isValidMuscleGroup(g: string): g is MuscleGroup {
  return (MUSCLE_GROUPS as string[]).includes(g);
}

/** Validates a new custom exercise name against existing names (case-insensitive). */
export function validateCustomExerciseName(
  name: string,
  existing: Exercise[],
): 'empty' | 'duplicate' | 'tooLong' | null {
  const trimmed = name.trim();
  if (!trimmed) return 'empty';
  if (trimmed.length > 60) return 'tooLong';
  const n = normalise(trimmed);
  if (existing.some((e) => normalise(e.name) === n)) return 'duplicate';
  return null;
}
