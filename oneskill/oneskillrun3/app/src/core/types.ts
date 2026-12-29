/**
 * Domain model. All weights are stored in kilograms; conversion to the user's
 * display unit happens only at the UI edge (see units.ts).
 * All timestamps are epoch milliseconds.
 */

export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'legs'
  | 'glutes'
  | 'core';

export const MUSCLE_GROUPS: MuscleGroup[] = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'legs',
  'glutes',
  'core',
];

export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'other';

/** Fields every synced record carries. */
export interface SyncMeta {
  id: string;
  updatedAt: number;
  /** Soft-delete tombstone so deletions can sync. UI must hide records with deletedAt set. */
  deletedAt?: number | null;
}

export interface Exercise extends SyncMeta {
  name: string;
  muscleGroup: MuscleGroup;
  equipment: Equipment;
  builtIn: boolean;
}

export interface TemplateExercise {
  /** Stable id of this entry inside the template (an exercise can appear twice). */
  key: string;
  exerciseId: string;
  plannedSets?: number | null;
  targetReps?: number | null;
  targetWeightKg?: number | null;
}

export interface WorkoutTemplate extends SyncMeta {
  name: string;
  exercises: TemplateExercise[];
}

export interface WorkoutSet {
  id: string;
  reps: number;
  weightKg: number;
  completed: boolean;
}

export interface WorkoutExercise {
  key: string;
  exerciseId: string;
  sets: WorkoutSet[];
  note?: string;
}

export interface WorkoutSession extends SyncMeta {
  name: string;
  templateId?: string | null;
  startedAt: number;
  /** Set when the workout is finished. Active workouts have endedAt null. */
  endedAt: number | null;
  exercises: WorkoutExercise[];
  note?: string;
}

export interface BodyweightEntry extends SyncMeta {
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  weightKg: number;
}

export type WeightUnit = 'kg' | 'lb';
export type ThemePreference = 'system' | 'light' | 'dark';

export interface Settings extends SyncMeta {
  unit: WeightUnit;
  theme: ThemePreference;
  restTimerSeconds: number;
  restTimerEnabled: boolean;
}

export const SETTINGS_ID = 'settings';

export const DEFAULT_SETTINGS: Settings = {
  id: SETTINGS_ID,
  updatedAt: 0,
  unit: 'kg',
  theme: 'system',
  restTimerSeconds: 90,
  restTimerEnabled: false,
};

export type CollectionName = 'exercises' | 'templates' | 'workouts' | 'bodyweights' | 'settings';
export const COLLECTIONS: CollectionName[] = [
  'exercises',
  'templates',
  'workouts',
  'bodyweights',
  'settings',
];
