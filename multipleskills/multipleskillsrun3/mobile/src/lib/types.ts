// Core data model. All weights are stored in kilograms; units only affect display.
export type MuscleGroup = 'chest' | 'back' | 'shoulders' | 'biceps' | 'triceps' | 'legs' | 'glutes' | 'core';
export type Unit = 'kg' | 'lb';

export interface Synced {
  id: string;
  updatedAt: number;
  deleted?: boolean;
}

export interface Exercise extends Synced {
  name: string;
  muscle: MuscleGroup;
  equipment: string;
  custom: boolean;
}

export interface TemplateExercise {
  exerciseId: string;
  sets: number;
  reps?: number;
  weight?: number;
}

export interface Template extends Synced {
  name: string;
  exercises: TemplateExercise[];
}

export interface WorkoutSet {
  id: string;
  reps: number | null;
  weight: number | null;
  completed: boolean;
}

export interface WorkoutExercise {
  id: string;
  exerciseId: string;
  sets: WorkoutSet[];
  note?: string;
}

export interface Workout extends Synced {
  templateId?: string;
  templateName?: string;
  startedAt: number;
  endedAt?: number;
  note?: string;
  exercises: WorkoutExercise[];
}

export interface BodyweightEntry extends Synced {
  date: string; // YYYY-MM-DD
  weight: number;
}

export interface Settings extends Synced {
  unit: Unit;
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
