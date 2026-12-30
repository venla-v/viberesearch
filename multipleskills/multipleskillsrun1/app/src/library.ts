import type { Exercise } from './logic/types';

export const MUSCLES = ['Chest', 'Back', 'Legs', 'Glutes', 'Shoulders', 'Biceps', 'Triceps', 'Core'] as const;

const LIB: [string, string, string, string][] = [
  ['bench-press', 'Bench Press', 'Chest', 'Barbell'],
  ['incline-db-press', 'Incline Dumbbell Press', 'Chest', 'Dumbbell'],
  ['push-up', 'Push-up', 'Chest', 'Bodyweight'],
  ['chest-fly', 'Cable Chest Fly', 'Chest', 'Cable'],
  ['deadlift', 'Deadlift', 'Back', 'Barbell'],
  ['pull-up', 'Pull-up', 'Back', 'Bodyweight'],
  ['barbell-row', 'Barbell Row', 'Back', 'Barbell'],
  ['lat-pulldown', 'Lat Pulldown', 'Back', 'Cable'],
  ['seated-row', 'Seated Cable Row', 'Back', 'Cable'],
  ['squat', 'Back Squat', 'Legs', 'Barbell'],
  ['leg-press', 'Leg Press', 'Legs', 'Machine'],
  ['romanian-deadlift', 'Romanian Deadlift', 'Legs', 'Barbell'],
  ['leg-curl', 'Leg Curl', 'Legs', 'Machine'],
  ['leg-extension', 'Leg Extension', 'Legs', 'Machine'],
  ['hip-thrust', 'Hip Thrust', 'Glutes', 'Barbell'],
  ['bulgarian-split-squat', 'Bulgarian Split Squat', 'Glutes', 'Dumbbell'],
  ['glute-bridge', 'Glute Bridge', 'Glutes', 'Bodyweight'],
  ['overhead-press', 'Overhead Press', 'Shoulders', 'Barbell'],
  ['db-shoulder-press', 'Dumbbell Shoulder Press', 'Shoulders', 'Dumbbell'],
  ['lateral-raise', 'Lateral Raise', 'Shoulders', 'Dumbbell'],
  ['face-pull', 'Face Pull', 'Shoulders', 'Cable'],
  ['barbell-curl', 'Barbell Curl', 'Biceps', 'Barbell'],
  ['db-curl', 'Dumbbell Curl', 'Biceps', 'Dumbbell'],
  ['hammer-curl', 'Hammer Curl', 'Biceps', 'Dumbbell'],
  ['tricep-pushdown', 'Tricep Pushdown', 'Triceps', 'Cable'],
  ['skull-crusher', 'Skull Crusher', 'Triceps', 'Barbell'],
  ['dip', 'Dip', 'Triceps', 'Bodyweight'],
  ['plank', 'Plank', 'Core', 'Bodyweight'],
  ['hanging-leg-raise', 'Hanging Leg Raise', 'Core', 'Bodyweight'],
  ['cable-crunch', 'Cable Crunch', 'Core', 'Cable'],
];

/** Built-in exercises ship with the app and are never synced; only custom ones are. */
export const BUILTIN: Exercise[] = LIB.map(([id, name, muscle, equipment]) => ({ id, name, muscle, equipment, custom: false, updatedAt: 0 }));
