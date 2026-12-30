// All weights are stored in kilograms; conversion to lb happens only for display/input.
export type Unit = 'kg' | 'lb';

/** Fields every synced record has. `deleted` records are tombstones kept so deletions sync. */
export type Meta = { id: string; updatedAt: number; deleted?: boolean };

export type MuscleGroup = 'chest' | 'back' | 'shoulders' | 'biceps' | 'triceps' | 'legs' | 'glutes' | 'core';

export type Exercise = Meta & { name: string; muscle: MuscleGroup; equipment?: string; builtin?: boolean };

export type TemplateItem = { exerciseId: string; sets: number; reps?: number; weight?: number };
export type Template = Meta & { name: string; items: TemplateItem[] };

export type WorkoutSet = { id: string; reps: number; weight: number; completed: boolean };
export type SessionExercise = { id: string; exerciseId: string; sets: WorkoutSet[]; note?: string };
export type Session = Meta & {
  name: string;
  templateId?: string;
  startedAt: number;
  endedAt?: number;
  note?: string;
  exercises: SessionExercise[];
};

export type Bodyweight = Meta & { date: string; weight: number }; // date = YYYY-MM-DD
export type Settings = Meta & { unit: Unit };

export type Data = {
  exercises: Exercise[]; // custom exercises only; built-ins live in code
  templates: Template[];
  sessions: Session[]; // finished workouts
  bodyweights: Bodyweight[];
  settings: Settings;
};
