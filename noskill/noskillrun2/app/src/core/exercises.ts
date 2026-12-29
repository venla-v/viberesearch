import type { Exercise, MuscleGroup } from './types';

type Def = [id: string, name: string, group: MuscleGroup, equipment: string];

/** Built-in library: the most popular 2–5 exercises per muscle group (FR-1). Names only. */
const DEFS: Def[] = [
  ['bench-press', 'Bench Press', 'chest', 'barbell'],
  ['incline-bench-press', 'Incline Bench Press', 'chest', 'barbell'],
  ['dumbbell-bench-press', 'Dumbbell Bench Press', 'chest', 'dumbbell'],
  ['chest-fly', 'Chest Fly', 'chest', 'dumbbell'],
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
  ['overhead-triceps-extension', 'Overhead Triceps Extension', 'triceps', 'dumbbell'],
  ['squat', 'Squat', 'legs', 'barbell'],
  ['leg-press', 'Leg Press', 'legs', 'machine'],
  ['romanian-deadlift', 'Romanian Deadlift', 'legs', 'barbell'],
  ['leg-curl', 'Leg Curl', 'legs', 'machine'],
  ['leg-extension', 'Leg Extension', 'legs', 'machine'],
  ['hip-thrust', 'Hip Thrust', 'glutes', 'barbell'],
  ['bulgarian-split-squat', 'Bulgarian Split Squat', 'glutes', 'dumbbell'],
  ['glute-bridge', 'Glute Bridge', 'glutes', 'bodyweight'],
  ['plank', 'Plank', 'core', 'bodyweight'],
  ['hanging-leg-raise', 'Hanging Leg Raise', 'core', 'bodyweight'],
  ['cable-crunch', 'Cable Crunch', 'core', 'cable'],
];

export const BUILT_IN_EXERCISES: Exercise[] = DEFS.map(([id, name, muscleGroup, equipment]) => ({
  id: `builtin:${id}`,
  name,
  muscleGroup,
  equipment,
  builtIn: true,
  updatedAt: 0,
}));

export function allExercises(custom: Record<string, Exercise>): Exercise[] {
  const list = [...BUILT_IN_EXERCISES, ...Object.values(custom).filter((e) => !e.deleted)];
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

/** Search by name (case- and accent-insensitive, all words must match) and filter by muscle group. */
export function searchExercises(list: Exercise[], query: string, group?: MuscleGroup | null): Exercise[] {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  const words = norm(query).split(/\s+/).filter(Boolean);
  return list.filter((e) => {
    if (group && e.muscleGroup !== group) return false;
    const name = norm(e.name).replace(/-/g, ' ');
    return words.every((w) => name.includes(w.replace(/-/g, ' ')));
  });
}

export function findExercise(id: string, custom: Record<string, Exercise>): Exercise | undefined {
  return custom[id] ?? BUILT_IN_EXERCISES.find((e) => e.id === id);
}

export function validateExerciseName(name: string, existing: Exercise[]): 'empty' | 'duplicate' | null {
  const trimmed = name.trim();
  if (!trimmed) return 'empty';
  if (existing.some((e) => !e.deleted && e.name.trim().toLowerCase() === trimmed.toLowerCase())) return 'duplicate';
  return null;
}
