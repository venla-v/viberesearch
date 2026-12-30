import type { Exercise, MuscleGroup } from './types';

export const MUSCLE_GROUPS: MuscleGroup[] = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Legs', 'Glutes', 'Core'];

// Built-in library (FR-1): a few popular exercises per muscle group. Ids are stable so history survives updates.
const RAW: [string, MuscleGroup, string][] = [
  ['Bench Press', 'Chest', 'Barbell'],
  ['Incline Dumbbell Press', 'Chest', 'Dumbbell'],
  ['Push-up', 'Chest', 'Bodyweight'],
  ['Cable Fly', 'Chest', 'Cable'],
  ['Deadlift', 'Back', 'Barbell'],
  ['Pull-up', 'Back', 'Bodyweight'],
  ['Barbell Row', 'Back', 'Barbell'],
  ['Lat Pulldown', 'Back', 'Cable'],
  ['Overhead Press', 'Shoulders', 'Barbell'],
  ['Lateral Raise', 'Shoulders', 'Dumbbell'],
  ['Face Pull', 'Shoulders', 'Cable'],
  ['Barbell Curl', 'Biceps', 'Barbell'],
  ['Dumbbell Curl', 'Biceps', 'Dumbbell'],
  ['Hammer Curl', 'Biceps', 'Dumbbell'],
  ['Triceps Pushdown', 'Triceps', 'Cable'],
  ['Skull Crusher', 'Triceps', 'Barbell'],
  ['Dip', 'Triceps', 'Bodyweight'],
  ['Squat', 'Legs', 'Barbell'],
  ['Leg Press', 'Legs', 'Machine'],
  ['Romanian Deadlift', 'Legs', 'Barbell'],
  ['Leg Curl', 'Legs', 'Machine'],
  ['Leg Extension', 'Legs', 'Machine'],
  ['Hip Thrust', 'Glutes', 'Barbell'],
  ['Bulgarian Split Squat', 'Glutes', 'Dumbbell'],
  ['Plank', 'Core', 'Bodyweight'],
  ['Hanging Leg Raise', 'Core', 'Bodyweight'],
  ['Cable Crunch', 'Core', 'Cable'],
];

export const BUILT_IN: Exercise[] = RAW.map(([name, muscle, equipment]) => ({
  id: 'b-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  name,
  muscle,
  equipment,
  custom: false,
  updatedAt: 0,
}));

export function searchExercises(all: Exercise[], query: string, muscle?: MuscleGroup | null): Exercise[] {
  const q = query.trim().toLowerCase();
  return all
    .filter((e) => !e.deleted && (!muscle || e.muscle === muscle) && (!q || e.name.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name));
}
