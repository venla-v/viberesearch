export type Unit = 'kg' | 'lb';
export type ThemePref = 'system' | 'light' | 'dark';

export const MUSCLE_GROUPS = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs', 'glutes', 'core'] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

/** Fields shared by every record that is synced with the backend. */
export interface SyncMeta {
  id: string;
  updatedAt: number;
  deleted?: boolean;
}

export interface Exercise extends SyncMeta {
  name: string;
  muscleGroup: MuscleGroup;
  equipment?: string;
  builtIn: boolean;
}

export interface TemplateExercise {
  /** Row id (an exercise can appear twice in a template). */
  id: string;
  exerciseId: string;
  plannedSets?: number;
  targetReps?: number;
  targetWeightKg?: number;
}

export interface Template extends SyncMeta {
  name: string;
  exercises: TemplateExercise[];
  createdAt: number;
}

export interface LoggedSet {
  id: string;
  reps: number | null;
  /** Weight is always stored in kilograms; converted for display. */
  weightKg: number | null;
  completed: boolean;
}

export interface SessionExercise {
  id: string;
  exerciseId: string;
  sets: LoggedSet[];
  note?: string;
}

export interface Session extends SyncMeta {
  name: string;
  templateId?: string | null;
  startedAt: number;
  endedAt: number;
  note?: string;
  exercises: SessionExercise[];
}

/** A workout in progress: like a session, but not finished yet. */
export interface ActiveWorkout {
  id: string;
  name: string;
  templateId?: string | null;
  startedAt: number;
  note?: string;
  exercises: SessionExercise[];
}

export interface BodyweightEntry extends SyncMeta {
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  weightKg: number;
}

export interface Settings {
  unit: Unit;
  theme: ThemePref;
  restTimerSec: number;
  updatedAt: number;
}

export type RecordKind = 'exercise' | 'template' | 'session' | 'bodyweight' | 'settings';
