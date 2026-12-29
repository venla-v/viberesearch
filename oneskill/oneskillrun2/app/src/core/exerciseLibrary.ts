import type { Equipment, Exercise, MuscleGroup } from './types';

/**
 * Built-in exercise library (FR-1): 2–5 popular exercises per muscle group, names only.
 * Ids are fixed so they are identical on every device and never need syncing.
 * To update the library (NFR-33) edit this list; keep existing ids stable.
 */
const LIBRARY: [id: string, name: string, group: MuscleGroup, equipment: Equipment][] = [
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
  ['lunge', 'Lunge', 'quads', 'dumbbell'],
  ['romanian-deadlift', 'Romanian Deadlift', 'hamstrings', 'barbell'],
  ['leg-curl', 'Leg Curl', 'hamstrings', 'machine'],
  ['hip-thrust', 'Hip Thrust', 'glutes', 'barbell'],
  ['bulgarian-split-squat', 'Bulgarian Split Squat', 'glutes', 'dumbbell'],
  ['glute-bridge', 'Glute Bridge', 'glutes', 'bodyweight'],
  ['standing-calf-raise', 'Standing Calf Raise', 'calves', 'machine'],
  ['seated-calf-raise', 'Seated Calf Raise', 'calves', 'machine'],
  ['plank', 'Plank', 'core', 'bodyweight'],
  ['hanging-leg-raise', 'Hanging Leg Raise', 'core', 'bodyweight'],
  ['cable-crunch', 'Cable Crunch', 'core', 'cable'],
];

export const BUILT_IN_PREFIX = 'builtin-';

export const BUILT_IN_EXERCISES: Exercise[] = LIBRARY.map(([id, name, muscleGroup, equipment]) => ({
  id: BUILT_IN_PREFIX + id,
  name,
  muscleGroup,
  equipment,
  builtIn: true,
  createdAt: 0,
  updatedAt: 0,
}));

export function isBuiltInId(id: string): boolean {
  return id.startsWith(BUILT_IN_PREFIX);
}

/** Combines built-ins with the user's (non-deleted) custom exercises, sorted by name. */
export function allExercises(custom: Record<string, Exercise>): Exercise[] {
  const list = [...BUILT_IN_EXERCISES, ...Object.values(custom).filter((e) => !e.deleted)];
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

/** FR-1: search by name (case/diacritic-insensitive substring) and filter by muscle group. */
export function filterExercises(list: Exercise[], query: string, group: MuscleGroup | null): Exercise[] {
  const q = normalize(query);
  return list.filter((e) => (group === null || e.muscleGroup === group) && (q === '' || normalize(e.name).includes(q)));
}

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Looks up an exercise (built-in or custom) by id. Deleted custom exercises are still resolved so history stays readable. */
export function findExercise(custom: Record<string, Exercise>, id: string): Exercise | undefined {
  return BUILT_IN_EXERCISES.find((e) => e.id === id) ?? custom[id];
}
