import { z } from 'zod';
import { EQUIPMENT, MUSCLE_GROUPS } from '../types';

/**
 * Every synced entity type, its local SQLite table and its fields. The same definition drives the
 * local schema, the sync engine and the server-side validation, so adding a field is one change.
 */
export type FieldKind = 'text' | 'int' | 'real' | 'bool';

export interface FieldDef {
  key: string;
  col: string;
  kind: FieldKind;
  nullable?: boolean;
}

export interface EntityDef {
  type: EntityType;
  table: string;
  fields: FieldDef[];
  schema: z.ZodType<Record<string, unknown>>;
  /** Extra SQL condition selecting rows that are synced (built-in exercises are not). */
  syncWhere?: string;
}

export const ENTITY_TYPES = [
  'exercise',
  'template',
  'templateExercise',
  'workout',
  'workoutExercise',
  'set',
  'bodyweight',
  'settings',
] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

const f = (key: string, kind: FieldKind, nullable = false): FieldDef => ({
  key,
  col: key.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()),
  kind,
  nullable,
});

const name = z.string().trim().min(1).max(100);
const note = z.string().max(2000).nullable();
const id = z.string().min(1).max(64);
const weight = z.number().min(0).max(10000);
const position = z.number().int().min(0).max(10000);
const ts = z.number().int().min(0);

export const ENTITIES: Record<EntityType, EntityDef> = {
  exercise: {
    type: 'exercise',
    table: 'exercises',
    fields: [f('name', 'text'), f('muscleGroup', 'text'), f('equipment', 'text'), f('isCustom', 'bool')],
    schema: z.object({
      name,
      muscleGroup: z.enum(MUSCLE_GROUPS as [string, ...string[]]),
      equipment: z.enum(EQUIPMENT as [string, ...string[]]),
      isCustom: z.literal(true),
    }),
    syncWhere: 'is_custom = 1',
  },
  template: {
    type: 'template',
    table: 'templates',
    fields: [f('name', 'text')],
    schema: z.object({ name }),
  },
  templateExercise: {
    type: 'templateExercise',
    table: 'template_exercises',
    fields: [
      f('templateId', 'text'),
      f('exerciseId', 'text'),
      f('position', 'int'),
      f('plannedSets', 'int'),
      f('targetReps', 'int', true),
      f('targetWeightKg', 'real', true),
    ],
    schema: z.object({
      templateId: id,
      exerciseId: id,
      position,
      plannedSets: z.number().int().min(0).max(50),
      targetReps: z.number().int().min(0).max(1000).nullable(),
      targetWeightKg: weight.nullable(),
    }),
  },
  workout: {
    type: 'workout',
    table: 'workouts',
    fields: [
      f('templateId', 'text', true),
      f('name', 'text'),
      f('startedAt', 'int'),
      f('endedAt', 'int', true),
      f('notes', 'text', true),
      f('status', 'text'),
    ],
    schema: z.object({
      templateId: id.nullable(),
      name,
      startedAt: ts,
      endedAt: ts.nullable(),
      notes: note,
      status: z.enum(['active', 'finished']),
    }),
  },
  workoutExercise: {
    type: 'workoutExercise',
    table: 'workout_exercises',
    fields: [f('workoutId', 'text'), f('exerciseId', 'text'), f('position', 'int'), f('notes', 'text', true)],
    schema: z.object({ workoutId: id, exerciseId: id, position, notes: note }),
  },
  set: {
    type: 'set',
    table: 'sets',
    fields: [
      f('workoutExerciseId', 'text'),
      f('position', 'int'),
      f('reps', 'int'),
      f('weightKg', 'real'),
      f('completed', 'bool'),
    ],
    schema: z.object({
      workoutExerciseId: id,
      position,
      reps: z.number().int().min(0).max(1000),
      weightKg: weight,
      completed: z.boolean(),
    }),
  },
  bodyweight: {
    type: 'bodyweight',
    table: 'bodyweights',
    fields: [f('date', 'text'), f('weightKg', 'real')],
    schema: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), weightKg: z.number().min(1).max(1000) }),
  },
  settings: {
    type: 'settings',
    table: 'settings',
    fields: [f('units', 'text'), f('restTimerEnabled', 'bool'), f('restTimerSeconds', 'int')],
    schema: z.object({
      units: z.enum(['kg', 'lb']),
      restTimerEnabled: z.boolean(),
      restTimerSeconds: z.number().int().min(10).max(1800),
    }),
  },
};

/** Push/pull before children, so parents arrive first on other devices. */
export const SYNC_ORDER: EntityType[] = [...ENTITY_TYPES];
