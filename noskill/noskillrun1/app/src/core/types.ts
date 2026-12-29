/**
 * Core domain types. All weights are stored in kilograms; conversion to the
 * user's display unit happens only in the UI layer (see units.ts).
 * All timestamps are epoch milliseconds.
 */

export type WeightUnit = 'kg' | 'lb';

export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'calves'
  | 'core';

export const MUSCLE_GROUPS: MuscleGroup[] = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'core',
];

/** Fields shared by every record that syncs with the backend. */
export interface SyncMeta {
  id: string;
  /** Last local modification time. */
  updatedAt: number;
  /** Soft-delete marker (tombstone) so deletions sync between devices. */
  deletedAt?: number | null;
  /** updatedAt of the version last confirmed by the server; undefined = never synced. */
  syncedAt?: number;
}

export interface Exercise extends SyncMeta {
  name: string;
  muscleGroup: MuscleGroup;
  equipment?: string;
  builtIn: boolean;
}

export interface TemplateExercise {
  /** Unique within the template (allows the same exercise twice). */
  key: string;
  exerciseId: string;
  plannedSets?: number;
  targetReps?: number;
  /** kg */
  targetWeight?: number;
}

export interface WorkoutTemplate extends SyncMeta {
  name: string;
  exercises: TemplateExercise[];
}

export interface SetEntry {
  id: string;
  reps: number | null;
  /** kg */
  weight: number | null;
  completed: boolean;
}

export interface WorkoutExercise {
  key: string;
  exerciseId: string;
  sets: SetEntry[];
  note?: string;
}

export interface Workout extends SyncMeta {
  name: string;
  templateId?: string | null;
  startedAt: number;
  endedAt?: number | null;
  /** Seconds. Set when the workout is finished. */
  durationSec?: number | null;
  note?: string;
  exercises: WorkoutExercise[];
}

export interface BodyweightEntry extends SyncMeta {
  /** ISO date yyyy-mm-dd (local day). */
  date: string;
  /** kg */
  weight: number;
}

export interface Settings extends SyncMeta {
  unit: WeightUnit;
  restTimerSec: number;
}

export type TimeRange = 'week' | 'month' | '6months' | 'year' | 'all';
export type Period = 'week' | 'month' | 'year';
