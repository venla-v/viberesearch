// Core domain types. All weights are stored in kilograms; conversion to the
// user's display unit happens only at the UI boundary (see units.ts).

export type MuscleGroup = 'chest' | 'back' | 'shoulders' | 'biceps' | 'triceps' | 'legs' | 'glutes' | 'calves' | 'core';

export const MUSCLE_GROUPS: MuscleGroup[] = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'legs',
  'glutes',
  'calves',
  'core',
];

export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'other';

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  equipment: Equipment;
  builtIn: boolean;
  /** Custom exercises are archived instead of deleted so history keeps its names. */
  archived?: boolean;
  updatedAt: number;
}

export interface TemplateExercise {
  id: string;
  exerciseId: string;
  plannedSets: number;
  targetReps?: number | null;
  targetWeight?: number | null; // kg
}

export interface Template {
  id: string;
  name: string;
  exercises: TemplateExercise[];
  createdAt: number;
  updatedAt: number;
}

export interface SetEntry {
  id: string;
  reps: number | null;
  weight: number | null; // kg
  completed: boolean;
  completedAt?: number | null;
}

export interface WorkoutExercise {
  id: string;
  exerciseId: string;
  sets: SetEntry[];
  note?: string;
}

export interface Workout {
  id: string;
  name: string;
  templateId: string | null;
  startedAt: number; // epoch ms
  endedAt: number | null; // null while in progress
  note?: string;
  exercises: WorkoutExercise[];
  updatedAt: number;
}

export interface BodyweightEntry {
  id: string;
  date: string; // YYYY-MM-DD (local date)
  weight: number; // kg
  updatedAt: number;
}

export type WeightUnit = 'kg' | 'lb';
export type ThemePreference = 'system' | 'light' | 'dark';

export interface Settings {
  unit: WeightUnit;
  theme: ThemePreference;
  restTimerEnabled: boolean;
  restTimerSeconds: number;
  updatedAt: number;
}

export const DEFAULT_SETTINGS: Settings = {
  unit: 'kg',
  theme: 'system',
  restTimerEnabled: false,
  restTimerSeconds: 90,
  updatedAt: 0,
};

/** Record types that are synced to the backend. */
export type RecordType = 'exercise' | 'template' | 'workout' | 'bodyweight' | 'settings';

export type RecordKey = `${RecordType}:${string}`;

export interface SyncState {
  /** Keys of records changed locally and not yet accepted by the server. */
  pending: Record<string, true>;
  /** Deletion timestamps for records deleted locally (key -> deletedAt). */
  tombstones: Record<string, number>;
  /** Server change cursor: highest server sequence number seen. */
  cursor: number;
  lastSyncAt: number | null;
  lastError: string | null;
}

export interface Account {
  userId: string;
  email: string;
  token: string;
}

export interface AppData {
  exercises: Record<string, Exercise>; // custom exercises only
  templates: Record<string, Template>;
  workouts: Record<string, Workout>; // finished workouts (history)
  bodyweight: Record<string, BodyweightEntry>;
  settings: Settings;
  active: Workout | null; // the in-progress workout, device local
  sync: SyncState;
  account: Account | null;
}

export const EMPTY_SYNC: SyncState = {
  pending: {},
  tombstones: {},
  cursor: 0,
  lastSyncAt: null,
  lastError: null,
};

export function emptyData(): AppData {
  return {
    exercises: {},
    templates: {},
    workouts: {},
    bodyweight: {},
    settings: { ...DEFAULT_SETTINGS },
    active: null,
    sync: { ...EMPTY_SYNC, pending: {}, tombstones: {} },
    account: null,
  };
}
