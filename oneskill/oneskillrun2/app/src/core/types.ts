/** Domain model. All weights are stored in kilograms; conversion happens only for display/input. */

export type ID = string;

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

export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'other';

/** Fields every synced record carries. `updatedAt` is ms since epoch. */
export interface SyncMeta {
  id: ID;
  createdAt: number;
  updatedAt: number;
  /** Tombstone: deleted records are kept until synced so the deletion propagates. */
  deleted?: boolean;
  /** Server revision this local copy is based on (undefined = never synced). */
  rev?: number;
}

export interface Exercise extends SyncMeta {
  name: string;
  muscleGroup: MuscleGroup;
  equipment?: Equipment;
  builtIn: boolean;
}

export interface TemplateExercise {
  /** Row id (stable for reordering in UI). */
  id: ID;
  exerciseId: ID;
  plannedSets?: number;
  targetReps?: number;
  targetWeightKg?: number;
}

export interface WorkoutTemplate extends SyncMeta {
  name: string;
  exercises: TemplateExercise[];
}

export interface SetEntry {
  id: ID;
  reps: number;
  weightKg: number;
  completed: boolean;
}

export interface SessionExercise {
  id: ID;
  exerciseId: ID;
  notes?: string;
  sets: SetEntry[];
}

export interface WorkoutSession extends SyncMeta {
  templateId?: ID;
  /** Name shown in history (template name or "Workout"). */
  name: string;
  startedAt: number;
  /** Undefined while the workout is in progress. */
  endedAt?: number;
  notes?: string;
  exercises: SessionExercise[];
}

export interface BodyweightEntry extends SyncMeta {
  /** Calendar date, YYYY-MM-DD (local). */
  date: string;
  weightKg: number;
}

export type WeightUnit = 'kg' | 'lb';

export interface Settings extends SyncMeta {
  unit: WeightUnit;
  restTimerEnabled: boolean;
  restTimerSeconds: number;
}

export type CollectionName = 'exercises' | 'templates' | 'sessions' | 'bodyweights' | 'settings';

export const COLLECTIONS: CollectionName[] = ['exercises', 'templates', 'sessions', 'bodyweights', 'settings'];

export interface CollectionTypes {
  exercises: Exercise;
  templates: WorkoutTemplate;
  sessions: WorkoutSession;
  bodyweights: BodyweightEntry;
  settings: Settings;
}

/** The whole local database: one map per collection, keyed by id. */
export type DataState = { [K in CollectionName]: Record<ID, CollectionTypes[K]> };

export const SETTINGS_ID = 'settings';

export function emptyData(): DataState {
  return { exercises: {}, templates: {}, sessions: {}, bodyweights: {}, settings: {} };
}
