import { Exercise, MuscleGroup } from './types';

// Built-in library (FR-1). Ids are stable so built-ins never duplicate across devices.
const BUILT_IN: [string, MuscleGroup, string][] = [
  ['Bench Press', 'chest', 'barbell'],
  ['Incline Dumbbell Press', 'chest', 'dumbbell'],
  ['Push-Up', 'chest', 'bodyweight'],
  ['Cable Fly', 'chest', 'cable'],
  ['Deadlift', 'back', 'barbell'],
  ['Pull-Up', 'back', 'bodyweight'],
  ['Barbell Row', 'back', 'barbell'],
  ['Lat Pulldown', 'back', 'cable'],
  ['Seated Cable Row', 'back', 'cable'],
  ['Overhead Press', 'shoulders', 'barbell'],
  ['Dumbbell Lateral Raise', 'shoulders', 'dumbbell'],
  ['Face Pull', 'shoulders', 'cable'],
  ['Barbell Curl', 'biceps', 'barbell'],
  ['Dumbbell Curl', 'biceps', 'dumbbell'],
  ['Hammer Curl', 'biceps', 'dumbbell'],
  ['Triceps Pushdown', 'triceps', 'cable'],
  ['Skull Crusher', 'triceps', 'barbell'],
  ['Dip', 'triceps', 'bodyweight'],
  ['Squat', 'quads', 'barbell'],
  ['Leg Press', 'quads', 'machine'],
  ['Leg Extension', 'quads', 'machine'],
  ['Bulgarian Split Squat', 'quads', 'dumbbell'],
  ['Romanian Deadlift', 'hamstrings', 'barbell'],
  ['Lying Leg Curl', 'hamstrings', 'machine'],
  ['Hip Thrust', 'glutes', 'barbell'],
  ['Glute Bridge', 'glutes', 'bodyweight'],
  ['Standing Calf Raise', 'calves', 'machine'],
  ['Seated Calf Raise', 'calves', 'machine'],
  ['Plank', 'core', 'bodyweight'],
  ['Hanging Leg Raise', 'core', 'bodyweight'],
  ['Cable Crunch', 'core', 'cable'],
];

export const builtInExercises = (): Exercise[] =>
  BUILT_IN.map(([name, muscleGroup, equipment]) => ({
    id: 'builtin-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name, muscleGroup, equipment, builtIn: true, updatedAt: 0,
  }));

export function searchExercises(list: Exercise[], query: string, group?: MuscleGroup): Exercise[] {
  const q = query.trim().toLowerCase();
  return list
    .filter(e => !e.deleted && (!group || e.muscleGroup === group) && e.name.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name));
}
