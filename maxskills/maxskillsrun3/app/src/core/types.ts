// Shared data model. Weights are always stored in kg; units are a display setting.
export type Unit = 'kg' | 'lb';

// Every synced record carries these fields so sync can merge last-write-wins and keep deletions.
export type Synced = { id: string; updatedAt: number; deleted?: boolean };

export type MuscleGroup =
  | 'Chest' | 'Back' | 'Shoulders' | 'Biceps' | 'Triceps' | 'Legs' | 'Glutes' | 'Core';

export type Exercise = Synced & { name: string; muscle: MuscleGroup; equipment?: string; custom: boolean };

export type TemplateItem = { exerciseId: string; sets?: number; reps?: number; weight?: number };
export type Template = Synced & { name: string; items: TemplateItem[] };

export type WorkoutSet = { id: string; reps: number; weight: number; done: boolean };
export type SessionExercise = { exerciseId: string; sets: WorkoutSet[]; note?: string };
export type Session = Synced & {
  name: string;
  templateId?: string;
  startedAt: number;
  endedAt?: number; // undefined while the workout is in progress
  notes?: string;
  exercises: SessionExercise[];
};

export type BodyweightEntry = Synced & { date: string; weight: number }; // date: YYYY-MM-DD

export type Settings = { unit: Unit; updatedAt: number };

export type DataState = {
  exercises: Exercise[]; // custom only; built-ins live in code
  templates: Template[];
  sessions: Session[]; // finished workouts
  bodyweight: BodyweightEntry[];
  settings: Settings;
};
