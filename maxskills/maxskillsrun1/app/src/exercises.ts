import type { Exercise, MuscleGroup } from './types';

// FR-1: the most popular exercises per muscle group, names only. Edit this list to update the library (NFR-33).
const LIBRARY: Record<MuscleGroup, string[]> = {
  chest: ['Bench Press', 'Incline Dumbbell Press', 'Push-up', 'Cable Fly'],
  back: ['Deadlift', 'Pull-up', 'Barbell Row', 'Lat Pulldown', 'Seated Cable Row'],
  shoulders: ['Overhead Press', 'Lateral Raise', 'Face Pull'],
  biceps: ['Barbell Curl', 'Dumbbell Curl', 'Hammer Curl'],
  triceps: ['Triceps Pushdown', 'Skull Crusher', 'Dips'],
  legs: ['Squat', 'Leg Press', 'Romanian Deadlift', 'Lunge', 'Leg Curl'],
  glutes: ['Hip Thrust', 'Bulgarian Split Squat', 'Glute Bridge'],
  core: ['Plank', 'Hanging Leg Raise', 'Cable Crunch'],
};

export const MUSCLE_GROUPS = Object.keys(LIBRARY) as MuscleGroup[];

export const BUILTIN_EXERCISES: Exercise[] = MUSCLE_GROUPS.flatMap((muscle) =>
  LIBRARY[muscle].map((name) => ({
    id: 'builtin:' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name,
    muscle,
    builtin: true,
    updatedAt: 0,
  })),
);
