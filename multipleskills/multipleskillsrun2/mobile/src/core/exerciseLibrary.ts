import type { Equipment, Exercise, MuscleGroup } from './types';

/**
 * Built-in library (FR-1): 2–5 popular exercises per muscle group, names only.
 * Ids are stable so they never need syncing. Edit this list to update the library (NFR-33).
 */
const LIBRARY: [string, string, MuscleGroup, Equipment][] = [
  ['bench-press', 'Bench Press', 'chest', 'barbell'],
  ['incline-dumbbell-press', 'Incline Dumbbell Press', 'chest', 'dumbbell'],
  ['dumbbell-fly', 'Dumbbell Fly', 'chest', 'dumbbell'],
  ['push-up', 'Push-up', 'chest', 'bodyweight'],
  ['deadlift', 'Deadlift', 'back', 'barbell'],
  ['pull-up', 'Pull-up', 'back', 'bodyweight'],
  ['barbell-row', 'Barbell Row', 'back', 'barbell'],
  ['lat-pulldown', 'Lat Pulldown', 'back', 'cable'],
  ['seated-cable-row', 'Seated Cable Row', 'back', 'cable'],
  ['overhead-press', 'Overhead Press', 'shoulders', 'barbell'],
  ['dumbbell-shoulder-press', 'Dumbbell Shoulder Press', 'shoulders', 'dumbbell'],
  ['lateral-raise', 'Lateral Raise', 'shoulders', 'dumbbell'],
  ['face-pull', 'Face Pull', 'shoulders', 'cable'],
  ['barbell-curl', 'Barbell Curl', 'biceps', 'barbell'],
  ['dumbbell-curl', 'Dumbbell Curl', 'biceps', 'dumbbell'],
  ['hammer-curl', 'Hammer Curl', 'biceps', 'dumbbell'],
  ['triceps-pushdown', 'Triceps Pushdown', 'triceps', 'cable'],
  ['skull-crusher', 'Skull Crusher', 'triceps', 'barbell'],
  ['dip', 'Dip', 'triceps', 'bodyweight'],
  ['squat', 'Squat', 'quads', 'barbell'],
  ['leg-press', 'Leg Press', 'quads', 'machine'],
  ['leg-extension', 'Leg Extension', 'quads', 'machine'],
  ['romanian-deadlift', 'Romanian Deadlift', 'hamstrings', 'barbell'],
  ['lying-leg-curl', 'Lying Leg Curl', 'hamstrings', 'machine'],
  ['hip-thrust', 'Hip Thrust', 'glutes', 'barbell'],
  ['bulgarian-split-squat', 'Bulgarian Split Squat', 'glutes', 'dumbbell'],
  ['standing-calf-raise', 'Standing Calf Raise', 'calves', 'machine'],
  ['seated-calf-raise', 'Seated Calf Raise', 'calves', 'machine'],
  ['plank', 'Plank', 'core', 'bodyweight'],
  ['hanging-leg-raise', 'Hanging Leg Raise', 'core', 'bodyweight'],
  ['cable-crunch', 'Cable Crunch', 'core', 'cable'],
];

export const BUILT_IN_EXERCISES: Exercise[] = LIBRARY.map(([id, name, muscleGroup, equipment]) => ({
  id: `builtin:${id}`, name, muscleGroup, equipment, builtIn: true, updatedAt: 0,
}));

/** Search by name (case- and accent-insensitive, every word must match) and filter by muscle group. */
export function searchExercises(list: Exercise[], query: string, group?: MuscleGroup | null): Exercise[] {
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const words = norm(query).split(/\s+/).filter(Boolean);
  return list
    .filter((e) => !group || e.muscleGroup === group)
    .filter((e) => words.every((w) => norm(e.name).includes(w)))
    .sort((a, b) => a.name.localeCompare(b.name));
}
