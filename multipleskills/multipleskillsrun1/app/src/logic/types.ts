export type Unit = 'kg' | 'lb';
/** Every synced record has an id, a last-change time and an optional tombstone. */
export interface Rec { id: string; updatedAt: number; deleted?: boolean }

export interface Exercise extends Rec { name: string; muscle: string; equipment?: string; custom: boolean }
export interface TemplateItem { exerciseId: string; sets?: number; reps?: number; weight?: number }
export interface Template extends Rec { name: string; items: TemplateItem[] }
/** Weight is always stored in kg; units only affect display. */
export interface WSet { id: string; reps: number; weight: number; done: boolean }
export interface WExercise { key: string; exerciseId: string; sets: WSet[]; note?: string }
export interface Workout extends Rec {
  startedAt: number; endedAt?: number; templateId?: string; notes?: string; exercises: WExercise[];
}
export interface Bodyweight extends Rec { date: string; weight: number }
export interface Point { t: number; value: number }
