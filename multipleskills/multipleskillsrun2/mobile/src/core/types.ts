export type Unit = 'kg' | 'lb';

export const MUSCLE_GROUPS = [
  'chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'core',
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const EQUIPMENT = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'other'] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  equipment: Equipment;
  builtIn: boolean;
  updatedAt: number;
}

export interface TemplateExercise {
  id: string;
  exerciseId: string;
  plannedSets?: number;
  targetReps?: number;
  targetWeightKg?: number;
}

export interface Template {
  id: string;
  name: string;
  exercises: TemplateExercise[];
  createdAt: number;
  updatedAt: number;
}

export interface WorkoutSet {
  id: string;
  reps: number | null;
  /** Always stored in kilograms; converted for display. */
  weightKg: number | null;
  completed: boolean;
}

export interface WorkoutExercise {
  id: string;
  exerciseId: string;
  note?: string;
  sets: WorkoutSet[];
}

export interface Workout {
  id: string;
  name: string;
  templateId?: string;
  startedAt: number;
  endedAt?: number;
  note?: string;
  exercises: WorkoutExercise[];
  updatedAt: number;
}

export interface BodyweightEntry {
  id: string;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  weightKg: number;
  updatedAt: number;
}

export interface Settings {
  id: 'settings';
  unit: Unit;
  theme: 'system' | 'light' | 'dark';
  restTimerEnabled: boolean;
  restTimerSeconds: number;
  updatedAt: number;
}

export const DEFAULT_SETTINGS: Settings = {
  id: 'settings', unit: 'kg', theme: 'system', restTimerEnabled: false, restTimerSeconds: 90, updatedAt: 0,
};
