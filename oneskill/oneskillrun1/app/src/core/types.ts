/**
 * Domain types. All weights are stored in kilograms; conversion to the user's
 * display unit happens only at the UI edge (see units.ts).
 * Every synced record carries `updatedAt` (ms epoch) and an optional `deleted`
 * tombstone so that deletions propagate during sync.
 */

export type ID = string;
export type WeightUnit = 'kg' | 'lb';

export const MUSCLE_GROUPS = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'legs',
  'glutes',
  'core',
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export interface SyncedRecord {
  id: ID;
  updatedAt: number;
  deleted?: boolean;
}

export interface Exercise extends SyncedRecord {
  name: string;
  muscleGroup: MuscleGroup;
  equipment?: string;
  builtIn: boolean;
}

export interface TemplateExercise {
  id: ID;
  exerciseId: ID;
  plannedSets?: number;
  targetReps?: number;
  targetWeightKg?: number;
}

export interface WorkoutTemplate extends SyncedRecord {
  name: string;
  exercises: TemplateExercise[];
  createdAt: number;
}

export interface SetEntry {
  id: ID;
  reps: number | null;
  weightKg: number | null;
  completed: boolean;
}

export interface SessionExercise {
  id: ID;
  exerciseId: ID;
  sets: SetEntry[];
  note?: string;
}

export interface WorkoutSession extends SyncedRecord {
  name: string;
  templateId?: ID;
  startedAt: number;
  /** Undefined while the workout is in progress. */
  endedAt?: number;
  note?: string;
  exercises: SessionExercise[];
}

export interface BodyweightEntry extends SyncedRecord {
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  weightKg: number;
}

export interface Settings extends SyncedRecord {
  unit: WeightUnit;
  /** 0 disables the rest timer. */
  restTimerSeconds: number;
}

export const DEFAULT_SETTINGS: Settings = {
  id: 'settings',
  unit: 'kg',
  restTimerSeconds: 0,
  updatedAt: 0,
};
