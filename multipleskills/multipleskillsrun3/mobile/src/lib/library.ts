import type { Exercise, MuscleGroup } from './types';

export const MUSCLE_GROUPS: MuscleGroup[] = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs', 'glutes', 'core'];

// FR-1: the most popular 2–5 exercises per muscle group. Ids are stable; never rename an id.
const B = (id: string, name: string, muscle: MuscleGroup, equipment: string): Exercise => ({
  id: `b-${id}`, name, muscle, equipment, custom: false, updatedAt: 0,
});

export const BUILT_IN_EXERCISES: Exercise[] = [
  B('bench-press', 'Bench Press', 'chest', 'Barbell'),
  B('incline-db-press', 'Incline Dumbbell Press', 'chest', 'Dumbbell'),
  B('chest-fly', 'Chest Fly', 'chest', 'Machine'),
  B('push-up', 'Push-up', 'chest', 'Bodyweight'),
  B('deadlift', 'Deadlift', 'back', 'Barbell'),
  B('pull-up', 'Pull-up', 'back', 'Bodyweight'),
  B('barbell-row', 'Barbell Row', 'back', 'Barbell'),
  B('lat-pulldown', 'Lat Pulldown', 'back', 'Cable'),
  B('seated-row', 'Seated Cable Row', 'back', 'Cable'),
  B('overhead-press', 'Overhead Press', 'shoulders', 'Barbell'),
  B('lateral-raise', 'Lateral Raise', 'shoulders', 'Dumbbell'),
  B('db-shoulder-press', 'Dumbbell Shoulder Press', 'shoulders', 'Dumbbell'),
  B('face-pull', 'Face Pull', 'shoulders', 'Cable'),
  B('barbell-curl', 'Barbell Curl', 'biceps', 'Barbell'),
  B('db-curl', 'Dumbbell Curl', 'biceps', 'Dumbbell'),
  B('hammer-curl', 'Hammer Curl', 'biceps', 'Dumbbell'),
  B('triceps-pushdown', 'Triceps Pushdown', 'triceps', 'Cable'),
  B('skull-crusher', 'Skull Crusher', 'triceps', 'Barbell'),
  B('dip', 'Dip', 'triceps', 'Bodyweight'),
  B('squat', 'Squat', 'legs', 'Barbell'),
  B('leg-press', 'Leg Press', 'legs', 'Machine'),
  B('romanian-deadlift', 'Romanian Deadlift', 'legs', 'Barbell'),
  B('leg-curl', 'Leg Curl', 'legs', 'Machine'),
  B('calf-raise', 'Calf Raise', 'legs', 'Machine'),
  B('hip-thrust', 'Hip Thrust', 'glutes', 'Barbell'),
  B('bulgarian-split-squat', 'Bulgarian Split Squat', 'glutes', 'Dumbbell'),
  B('glute-bridge', 'Glute Bridge', 'glutes', 'Bodyweight'),
  B('plank', 'Plank', 'core', 'Bodyweight'),
  B('hanging-leg-raise', 'Hanging Leg Raise', 'core', 'Bodyweight'),
  B('cable-crunch', 'Cable Crunch', 'core', 'Cable'),
];

export function searchExercises(all: Exercise[], query: string, muscle: MuscleGroup | null): Exercise[] {
  const q = query.trim().toLowerCase();
  return all
    .filter((e) => !e.deleted && (!muscle || e.muscle === muscle) && (!q || e.name.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name));
}
