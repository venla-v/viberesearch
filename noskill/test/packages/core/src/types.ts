/** Domain types shared by the mobile app and the backend. All weights are stored in kilograms. */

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

export const EQUIPMENT: Equipment[] = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'other'];

export type WeightUnit = 'kg' | 'lb';

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  equipment: Equipment;
  isCustom: boolean;
}

export interface Template {
  id: string;
  name: string;
  updatedAt: number;
}

export interface TemplateExercise {
  id: string;
  templateId: string;
  exerciseId: string;
  position: number;
  plannedSets: number;
  targetReps: number | null;
  targetWeightKg: number | null;
}

export type WorkoutStatus = 'active' | 'finished';

export interface Workout {
  id: string;
  templateId: string | null;
  name: string;
  startedAt: number;
  endedAt: number | null;
  notes: string | null;
  status: WorkoutStatus;
}

export interface WorkoutExercise {
  id: string;
  workoutId: string;
  exerciseId: string;
  position: number;
  notes: string | null;
}

export interface WorkoutSet {
  id: string;
  workoutExerciseId: string;
  position: number;
  reps: number;
  weightKg: number;
  completed: boolean;
}

export interface BodyweightEntry {
  id: string;
  /** Calendar date, YYYY-MM-DD. */
  date: string;
  weightKg: number;
}

export interface Settings {
  units: WeightUnit;
  restTimerEnabled: boolean;
  restTimerSeconds: number;
}

export const DEFAULT_SETTINGS: Settings = {
  units: 'kg',
  restTimerEnabled: false,
  restTimerSeconds: 90,
};

/** A finished workout with everything needed for history and statistics. */
export interface WorkoutDetail extends Workout {
  exercises: Array<WorkoutExercise & { exercise: Exercise; sets: WorkoutSet[] }>;
}

export interface TemplateDetail extends Template {
  exercises: Array<TemplateExercise & { exercise: Exercise }>;
}
