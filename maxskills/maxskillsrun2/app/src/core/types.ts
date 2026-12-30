// All weights are stored in kilograms; conversion happens only at the UI edge.
export type MuscleGroup =
  | 'chest' | 'back' | 'shoulders' | 'biceps' | 'triceps'
  | 'quads' | 'hamstrings' | 'glutes' | 'calves' | 'core';

export const MUSCLE_GROUPS: MuscleGroup[] = [
  'chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'core',
];

/** Every synced record carries these fields; deleted records stay as tombstones so deletions sync. */
export interface Syncable {
  id: string;
  updatedAt: number;
  deleted?: boolean;
}

export interface Exercise extends Syncable {
  name: string;
  muscleGroup: MuscleGroup;
  equipment?: string;
  builtIn: boolean;
}

export interface TemplateExercise {
  exerciseId: string;
  plannedSets: number;
  targetReps?: number;
  targetWeightKg?: number;
}

export interface Template extends Syncable {
  name: string;
  exercises: TemplateExercise[];
}

export interface WorkoutSet {
  id: string;
  reps: number;
  weightKg: number;
  completed: boolean;
}

export interface SessionExercise {
  id: string;
  exerciseId: string;
  sets: WorkoutSet[];
  note?: string;
}

export interface Session extends Syncable {
  startedAt: number;
  endedAt?: number;
  templateId?: string;
  note?: string;
  exercises: SessionExercise[];
}

export interface BodyweightEntry extends Syncable {
  date: string; // YYYY-MM-DD
  weightKg: number;
}

export type Unit = 'kg' | 'lb';

export interface Settings {
  unit: Unit;
}

export interface Account {
  email: string;
  token: string;
  /** Server change cursor; 0 = never synced. */
  cursor: number;
  lastSyncAt?: number;
}

export interface AppData {
  exercises: Exercise[];
  templates: Template[];
  sessions: Session[];
  bodyweights: BodyweightEntry[];
  settings: Settings;
  /** The unfinished workout, persisted so it survives restarts (FR-13). Never synced. */
  active?: Session;
  account?: Account;
}

export type Collection = 'exercises' | 'templates' | 'sessions' | 'bodyweights';
export const COLLECTIONS: Collection[] = ['exercises', 'templates', 'sessions', 'bodyweights'];
