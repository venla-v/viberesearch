import { BUILT_IN_EXERCISES } from '../exercises';
import { personalBests, type PersonalBests } from '../stats';
import { ENTITIES, type EntityType } from '../sync/entities';
import type { PushChange, ServerRecord } from '../sync/protocol';
import {
  DEFAULT_SETTINGS,
  type BodyweightEntry,
  type Equipment,
  type Exercise,
  type MuscleGroup,
  type Settings,
  type Template,
  type TemplateDetail,
  type TemplateExercise,
  type Workout,
  type WorkoutDetail,
  type WorkoutExercise,
  type WorkoutSet,
} from '../types';
import { Mutex, type SqlDb, type SqlValue } from './adapter';
import { migrate } from './schema';

export interface StoreOptions {
  /** UUID generator (expo-crypto in the app, node:crypto in tests). */
  newId: () => string;
  /** Clock, injectable for tests. */
  now?: () => number;
}

export interface PreviousPerformance {
  workoutId: string;
  startedAt: number;
  sets: Array<Pick<WorkoutSet, 'reps' | 'weightKg' | 'completed'>>;
}

export interface WorkoutSummary extends Workout {
  exerciseCount: number;
  setCount: number;
  exerciseNames: string[];
}

export type UncompletedSetsAction = 'keep' | 'complete' | 'remove';

type Row = Record<string, unknown>;
const SETTINGS_ID = 'settings';
const DEFAULT_PLANNED_SETS = 3;

/**
 * Local, offline-first data store (TR-3). Every change is written to SQLite immediately, so nothing
 * is lost if the app is closed or crashes mid-workout (FR-13, NFR-13). Rows are soft-deleted and
 * flagged dirty so the sync engine can push them when a connection is available.
 */
export class LocalStore {
  private readonly mutex = new Mutex();
  private readonly newId: () => string;
  private readonly clock: () => number;
  private lastTs = 0;

  constructor(
    readonly db: SqlDb,
    opts: StoreOptions,
  ) {
    this.newId = opts.newId;
    this.clock = opts.now ?? Date.now;
  }

  /** Strictly increasing timestamps, so two quick edits never tie. */
  now(): number {
    const t = Math.max(this.clock(), this.lastTs + 1);
    this.lastTs = t;
    return t;
  }

  async init(): Promise<void> {
    await migrate(this.db);
    await this.write(async () => {
      await this.seedBuiltIns();
      const settings = await this.db.get('SELECT id FROM settings WHERE id = ?', [SETTINGS_ID]);
      if (!settings) {
        // Not dirty: defaults shouldn't overwrite settings already stored on the server.
        await this.insert('settings', SETTINGS_ID, { ...DEFAULT_SETTINGS }, { dirty: false, updatedAt: 0 });
      }
      if (!(await this.getMeta('deviceId'))) await this.setMeta('deviceId', this.newId());
    });
  }

  private async seedBuiltIns(): Promise<void> {
    for (const e of BUILT_IN_EXERCISES) {
      await this.db.run(
        `INSERT INTO exercises (id, name, muscle_group, equipment, is_custom, updated_at, dirty)
         VALUES (?, ?, ?, ?, 0, 0, 0)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, muscle_group = excluded.muscle_group,
           equipment = excluded.equipment, deleted = 0`,
        [e.id, e.name, e.muscleGroup, e.equipment],
      );
    }
  }

  /** Runs a write operation serialised and in a transaction. */
  write<T>(fn: () => Promise<T>): Promise<T> {
    return this.mutex.run(() => this.db.transaction(fn));
  }

  // ---------------------------------------------------------------- generic row helpers

  private toParams(type: EntityType, data: Record<string, unknown>): { cols: string[]; values: SqlValue[] } {
    const cols: string[] = [];
    const values: SqlValue[] = [];
    for (const field of ENTITIES[type].fields) {
      if (!(field.key in data)) continue;
      const v = data[field.key];
      cols.push(field.col);
      values.push(field.kind === 'bool' ? (v ? 1 : 0) : v === undefined ? null : (v as SqlValue));
    }
    return { cols, values };
  }

  private fromRow<T>(type: EntityType, row: Row): T {
    const out: Row = { id: row.id };
    for (const field of ENTITIES[type].fields) {
      const v = row[field.col];
      out[field.key] = field.kind === 'bool' ? v === 1 : v ?? null;
    }
    return out as T;
  }

  private async insert(
    type: EntityType,
    id: string,
    data: Record<string, unknown>,
    opts: { dirty?: boolean; updatedAt?: number } = {},
  ): Promise<void> {
    const { cols, values } = this.toParams(type, data);
    const all = ['id', ...cols, 'updated_at', 'dirty'];
    await this.db.run(
      `INSERT INTO ${ENTITIES[type].table} (${all.join(', ')}) VALUES (${all.map(() => '?').join(', ')})`,
      [id, ...values, opts.updatedAt ?? this.now(), opts.dirty === false ? 0 : 1],
    );
  }

  private async update(type: EntityType, id: string, patch: Record<string, unknown>): Promise<void> {
    const { cols, values } = this.toParams(type, patch);
    if (!cols.length) return;
    await this.db.run(
      `UPDATE ${ENTITIES[type].table} SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ?, dirty = 1
       WHERE id = ? AND deleted = 0`,
      [...values, this.now(), id],
    );
  }

  private async softDelete(type: EntityType, where: string, params: SqlValue[]): Promise<void> {
    await this.db.run(
      `UPDATE ${ENTITIES[type].table} SET deleted = 1, updated_at = ?, dirty = 1 WHERE deleted = 0 AND (${where})`,
      [this.now(), ...params],
    );
  }

  private async getOne<T>(type: EntityType, id: string): Promise<T | null> {
    const row = await this.db.get<Row>(`SELECT * FROM ${ENTITIES[type].table} WHERE id = ? AND deleted = 0`, [id]);
    return row ? this.fromRow<T>(type, row) : null;
  }

  private async getMany<T>(type: EntityType, where: string, params: SqlValue[], order = 'position'): Promise<T[]> {
    const rows = await this.db.all<Row>(
      `SELECT * FROM ${ENTITIES[type].table} WHERE deleted = 0 AND (${where}) ORDER BY ${order}`,
      params,
    );
    return rows.map((r) => this.fromRow<T>(type, r));
  }

  private async renumber(type: 'templateExercise' | 'workoutExercise' | 'set', orderedIds: string[]): Promise<void> {
    const table = ENTITIES[type].table;
    for (let i = 0; i < orderedIds.length; i++) {
      const row = await this.db.get<{ position: number }>(`SELECT position FROM ${table} WHERE id = ?`, [orderedIds[i]!]);
      if (row && row.position !== i) await this.update(type, orderedIds[i]!, { position: i });
    }
  }

  // ---------------------------------------------------------------- meta

  async getMeta(key: string): Promise<string | null> {
    const row = await this.db.get<{ value: string | null }>('SELECT value FROM meta WHERE key = ?', [key]);
    return row?.value ?? null;
  }

  async setMeta(key: string, value: string | null): Promise<void> {
    await this.db.run('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [
      key,
      value,
    ]);
  }

  // ---------------------------------------------------------------- exercises (FR-1, FR-2)

  async listExercises(): Promise<Exercise[]> {
    return this.getMany<Exercise>('exercise', '1 = 1', [], 'name COLLATE NOCASE');
  }

  /** Includes deleted custom exercises, so history keeps showing their names. */
  async getExercise(id: string): Promise<Exercise | null> {
    const row = await this.db.get<Row>('SELECT * FROM exercises WHERE id = ?', [id]);
    return row ? this.fromRow<Exercise>('exercise', row) : null;
  }

  async createCustomExercise(input: { name: string; muscleGroup: MuscleGroup; equipment: Equipment }): Promise<Exercise> {
    const name = input.name.trim();
    if (!name) throw new Error('Exercise name is required');
    const id = this.newId();
    const ex: Exercise = { id, name, muscleGroup: input.muscleGroup, equipment: input.equipment, isCustom: true };
    await this.write(() => this.insert('exercise', id, { ...ex }));
    return ex;
  }

  async deleteCustomExercise(id: string): Promise<void> {
    await this.write(() => this.softDelete('exercise', 'id = ? AND is_custom = 1', [id]));
  }

  // ---------------------------------------------------------------- templates (FR-3..FR-6)

  async listTemplates(): Promise<Array<Template & { exerciseCount: number }>> {
    const rows = await this.db.all<Row>(
      `SELECT t.id, t.name, t.updated_at,
         (SELECT COUNT(*) FROM template_exercises te WHERE te.template_id = t.id AND te.deleted = 0) AS cnt
       FROM templates t WHERE t.deleted = 0 ORDER BY t.name COLLATE NOCASE`,
    );
    return rows.map((r) => ({
      id: r.id as string,
      name: r.name as string,
      updatedAt: r.updated_at as number,
      exerciseCount: r.cnt as number,
    }));
  }

  async getTemplate(id: string): Promise<TemplateDetail | null> {
    const t = await this.db.get<Row>('SELECT * FROM templates WHERE id = ? AND deleted = 0', [id]);
    if (!t) return null;
    const items = await this.getMany<TemplateExercise>('templateExercise', 'template_id = ?', [id]);
    const exercises = [];
    for (const item of items) {
      const exercise = await this.getExercise(item.exerciseId);
      if (exercise) exercises.push({ ...item, exercise });
    }
    return { id, name: t.name as string, updatedAt: t.updated_at as number, exercises };
  }

  async createTemplate(name: string, exerciseIds: string[] = []): Promise<string> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Template name is required');
    const id = this.newId();
    await this.write(async () => {
      await this.insert('template', id, { name: trimmed });
      for (const exId of exerciseIds) await this.addTemplateExerciseRaw(id, exId);
    });
    return id;
  }

  async renameTemplate(id: string, name: string): Promise<void> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Template name is required');
    await this.write(() => this.update('template', id, { name: trimmed }));
  }

  private async addTemplateExerciseRaw(
    templateId: string,
    exerciseId: string,
    extra: Partial<Pick<TemplateExercise, 'plannedSets' | 'targetReps' | 'targetWeightKg'>> = {},
  ): Promise<string> {
    const pos = await this.db.get<{ n: number }>(
      'SELECT COUNT(*) AS n FROM template_exercises WHERE template_id = ? AND deleted = 0',
      [templateId],
    );
    const id = this.newId();
    await this.insert('templateExercise', id, {
      templateId,
      exerciseId,
      position: pos?.n ?? 0,
      plannedSets: extra.plannedSets ?? DEFAULT_PLANNED_SETS,
      targetReps: extra.targetReps ?? null,
      targetWeightKg: extra.targetWeightKg ?? null,
    });
    return id;
  }

  async addTemplateExercise(templateId: string, exerciseId: string): Promise<string> {
    return this.write(async () => {
      const id = await this.addTemplateExerciseRaw(templateId, exerciseId);
      await this.touchTemplate(templateId);
      return id;
    });
  }

  private async touchTemplate(templateId: string): Promise<void> {
    await this.db.run('UPDATE templates SET updated_at = ?, dirty = 1 WHERE id = ?', [this.now(), templateId]);
  }

  async updateTemplateExercise(
    id: string,
    patch: Partial<Pick<TemplateExercise, 'plannedSets' | 'targetReps' | 'targetWeightKg'>>,
  ): Promise<void> {
    await this.write(() => this.update('templateExercise', id, patch));
  }

  async removeTemplateExercise(id: string): Promise<void> {
    await this.write(async () => {
      const item = await this.getOne<TemplateExercise>('templateExercise', id);
      if (!item) return;
      await this.softDelete('templateExercise', 'id = ?', [id]);
      const rest = await this.getMany<TemplateExercise>('templateExercise', 'template_id = ?', [item.templateId]);
      await this.renumber('templateExercise', rest.map((r) => r.id));
    });
  }

  async reorderTemplateExercises(templateId: string, orderedIds: string[]): Promise<void> {
    await this.write(async () => {
      await this.renumber('templateExercise', orderedIds);
      await this.touchTemplate(templateId);
    });
  }

  async duplicateTemplate(id: string, copySuffix = ' (copy)'): Promise<string> {
    const t = await this.getTemplate(id);
    if (!t) throw new Error('Template not found');
    const newId = this.newId();
    await this.write(async () => {
      await this.insert('template', newId, { name: (t.name + copySuffix).slice(0, 100) });
      for (const e of t.exercises) {
        await this.addTemplateExerciseRaw(newId, e.exerciseId, e);
      }
    });
    return newId;
  }

  /** TR-10: past workouts based on the template are kept. */
  async deleteTemplate(id: string): Promise<void> {
    await this.write(async () => {
      await this.softDelete('templateExercise', 'template_id = ?', [id]);
      await this.softDelete('template', 'id = ?', [id]);
    });
  }

  // ---------------------------------------------------------------- previous results (FR-18..FR-20)

  /** The sets from the last finished workout containing this exercise. */
  async getPreviousPerformance(exerciseId: string, excludeWorkoutId?: string): Promise<PreviousPerformance | null> {
    const we = await this.db.get<{ we_id: string; workout_id: string; started_at: number }>(
      `SELECT we.id AS we_id, w.id AS workout_id, w.started_at
       FROM workout_exercises we JOIN workouts w ON w.id = we.workout_id
       WHERE we.exercise_id = ? AND we.deleted = 0 AND w.deleted = 0 AND w.status = 'finished' AND w.id != ?
         AND EXISTS (SELECT 1 FROM sets s WHERE s.workout_exercise_id = we.id AND s.deleted = 0)
       ORDER BY w.started_at DESC, we.position DESC LIMIT 1`,
      [exerciseId, excludeWorkoutId ?? ''],
    );
    if (!we) return null;
    const sets = await this.getMany<WorkoutSet>('set', 'workout_exercise_id = ?', [we.we_id]);
    return {
      workoutId: we.workout_id,
      startedAt: we.started_at,
      sets: sets.map((s) => ({ reps: s.reps, weightKg: s.weightKg, completed: s.completed })),
    };
  }

  /** Best completed-set values in finished workouts, excluding the given workout. */
  async getPersonalBests(exerciseId: string, excludeWorkoutId?: string): Promise<PersonalBests | null> {
    const rows = await this.db.all<{ reps: number; weight_kg: number }>(
      `SELECT s.reps, s.weight_kg FROM sets s
       JOIN workout_exercises we ON we.id = s.workout_exercise_id
       JOIN workouts w ON w.id = we.workout_id
       WHERE we.exercise_id = ? AND s.completed = 1 AND s.deleted = 0 AND we.deleted = 0 AND w.deleted = 0
         AND w.status = 'finished' AND w.id != ?`,
      [exerciseId, excludeWorkoutId ?? ''],
    );
    if (!rows.length) return null;
    return personalBests(rows.map((r) => ({ reps: r.reps, weightKg: r.weight_kg })));
  }

  // ---------------------------------------------------------------- workouts (FR-7..FR-17)

  async getActiveWorkout(): Promise<Workout | null> {
    const rows = await this.getMany<Workout>('workout', "status = 'active'", [], 'started_at DESC');
    return rows[0] ?? null;
  }

  /** FR-7: start from a template or empty. Sets are pre-filled from previous results (FR-19). */
  async startWorkout(opts: { templateId?: string | null; name: string }): Promise<string> {
    const template = opts.templateId ? await this.getTemplate(opts.templateId) : null;
    const id = this.newId();
    await this.write(async () => {
      await this.insert('workout', id, {
        templateId: template?.id ?? null,
        name: (template?.name ?? opts.name).trim() || opts.name,
        startedAt: this.clock(),
        endedAt: null,
        notes: null,
        status: 'active',
      });
      for (const item of template?.exercises ?? []) {
        await this.addWorkoutExerciseRaw(id, item.exerciseId, item);
      }
    });
    return id;
  }

  private async addWorkoutExerciseRaw(
    workoutId: string,
    exerciseId: string,
    plan?: Pick<TemplateExercise, 'plannedSets' | 'targetReps' | 'targetWeightKg'>,
  ): Promise<string> {
    const pos = await this.db.get<{ n: number }>(
      'SELECT COUNT(*) AS n FROM workout_exercises WHERE workout_id = ? AND deleted = 0',
      [workoutId],
    );
    const weId = this.newId();
    await this.insert('workoutExercise', weId, { workoutId, exerciseId, position: pos?.n ?? 0, notes: null });
    const prev = await this.getPreviousPerformance(exerciseId, workoutId);
    const count = plan && plan.plannedSets > 0 ? plan.plannedSets : prev?.sets.length || 1;
    for (let i = 0; i < count; i++) {
      const p = prev?.sets[Math.min(i, prev.sets.length - 1)];
      await this.insert('set', this.newId(), {
        workoutExerciseId: weId,
        position: i,
        reps: p?.reps ?? plan?.targetReps ?? 0,
        weightKg: p?.weightKg ?? plan?.targetWeightKg ?? 0,
        completed: false,
      });
    }
    return weId;
  }

  async addWorkoutExercise(workoutId: string, exerciseId: string): Promise<string> {
    return this.write(() => this.addWorkoutExerciseRaw(workoutId, exerciseId));
  }

  async removeWorkoutExercise(workoutExerciseId: string): Promise<void> {
    await this.write(async () => {
      const we = await this.getOne<WorkoutExercise>('workoutExercise', workoutExerciseId);
      if (!we) return;
      await this.softDelete('set', 'workout_exercise_id = ?', [workoutExerciseId]);
      await this.softDelete('workoutExercise', 'id = ?', [workoutExerciseId]);
      const rest = await this.getMany<WorkoutExercise>('workoutExercise', 'workout_id = ?', [we.workoutId]);
      await this.renumber('workoutExercise', rest.map((r) => r.id));
    });
  }

  async reorderWorkoutExercises(orderedIds: string[]): Promise<void> {
    await this.write(() => this.renumber('workoutExercise', orderedIds));
  }

  /** Adds a set pre-filled with the previous set in this workout, or last time's values. */
  async addSet(workoutExerciseId: string): Promise<string> {
    return this.write(async () => {
      const sets = await this.getMany<WorkoutSet>('set', 'workout_exercise_id = ?', [workoutExerciseId]);
      let template: { reps: number; weightKg: number } | undefined = sets[sets.length - 1];
      if (!template) {
        const we = await this.getOne<WorkoutExercise>('workoutExercise', workoutExerciseId);
        const prev = we ? await this.getPreviousPerformance(we.exerciseId, we.workoutId) : null;
        template = prev?.sets[0];
      }
      const id = this.newId();
      await this.insert('set', id, {
        workoutExerciseId,
        position: sets.length,
        reps: template?.reps ?? 0,
        weightKg: template?.weightKg ?? 0,
        completed: false,
      });
      return id;
    });
  }

  async updateSet(id: string, patch: Partial<Pick<WorkoutSet, 'reps' | 'weightKg' | 'completed'>>): Promise<void> {
    if (patch.reps !== undefined && !(Number.isInteger(patch.reps) && patch.reps >= 0)) throw new Error('Invalid reps');
    if (patch.weightKg !== undefined && !(patch.weightKg >= 0)) throw new Error('Invalid weight');
    await this.write(() => this.update('set', id, patch));
  }

  async deleteSet(id: string): Promise<void> {
    await this.write(async () => {
      const set = await this.getOne<WorkoutSet>('set', id);
      if (!set) return;
      await this.softDelete('set', 'id = ?', [id]);
      const rest = await this.getMany<WorkoutSet>('set', 'workout_exercise_id = ?', [set.workoutExerciseId]);
      await this.renumber('set', rest.map((r) => r.id));
    });
  }

  /** Restores a deleted set (undo). */
  async restoreSet(id: string): Promise<void> {
    await this.write(async () => {
      await this.db.run('UPDATE sets SET deleted = 0, updated_at = ?, dirty = 1 WHERE id = ?', [this.now(), id]);
      const set = await this.getOne<WorkoutSet>('set', id);
      if (!set) return;
      const rest = await this.getMany<WorkoutSet>('set', 'workout_exercise_id = ?', [set.workoutExerciseId], 'position, updated_at');
      await this.renumber('set', rest.map((r) => r.id));
    });
  }

  async updateWorkout(id: string, patch: Partial<Pick<Workout, 'name' | 'notes' | 'startedAt' | 'endedAt'>>): Promise<void> {
    if (patch.name !== undefined && !patch.name.trim()) throw new Error('Name is required');
    if (patch.startedAt !== undefined || patch.endedAt !== undefined) {
      const w = await this.getOne<Workout>('workout', id);
      const start = patch.startedAt ?? w?.startedAt ?? 0;
      const end = patch.endedAt !== undefined ? patch.endedAt : w?.endedAt ?? null;
      if (end !== null && end < start) throw new Error('End time must be after start time');
    }
    await this.write(() => this.update('workout', id, patch));
  }

  async updateWorkoutExerciseNotes(id: string, notes: string | null): Promise<void> {
    await this.write(() => this.update('workoutExercise', id, { notes: notes?.trim() ? notes.trim() : null }));
  }

  async countUncompletedSets(workoutId: string): Promise<number> {
    const row = await this.db.get<{ n: number }>(
      `SELECT COUNT(*) AS n FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
       WHERE we.workout_id = ? AND we.deleted = 0 AND s.deleted = 0 AND s.completed = 0`,
      [workoutId],
    );
    return row?.n ?? 0;
  }

  /** FR-11, FR-12: records the end time and saves the workout to history. */
  async finishWorkout(id: string, uncompleted: UncompletedSetsAction = 'keep'): Promise<void> {
    await this.write(async () => {
      const sets = await this.db.all<{ id: string }>(
        `SELECT s.id FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
         WHERE we.workout_id = ? AND we.deleted = 0 AND s.deleted = 0 AND s.completed = 0`,
        [id],
      );
      for (const s of sets) {
        if (uncompleted === 'complete') await this.update('set', s.id, { completed: true });
        if (uncompleted === 'remove') await this.softDelete('set', 'id = ?', [s.id]);
      }
      if (uncompleted === 'remove') {
        const wes = await this.getMany<WorkoutExercise>('workoutExercise', 'workout_id = ?', [id]);
        for (const we of wes) {
          const left = await this.getMany<WorkoutSet>('set', 'workout_exercise_id = ?', [we.id]);
          await this.renumber('set', left.map((s) => s.id));
        }
      }
      await this.update('workout', id, { status: 'finished', endedAt: Math.max(this.clock(), (await this.getOne<Workout>('workout', id))?.startedAt ?? 0) });
    });
  }

  /** FR-12 discard, FR-21 delete. */
  async deleteWorkout(id: string): Promise<void> {
    await this.write(async () => {
      await this.softDelete(
        'set',
        'workout_exercise_id IN (SELECT id FROM workout_exercises WHERE workout_id = ?)',
        [id],
      );
      await this.softDelete('workoutExercise', 'workout_id = ?', [id]);
      await this.softDelete('workout', 'id = ?', [id]);
    });
  }

  /** FR-14: save a workout's exercises (and set counts) as a new template. */
  async saveWorkoutAsTemplate(workoutId: string, name: string): Promise<string> {
    const w = await this.getWorkoutDetail(workoutId);
    if (!w) throw new Error('Workout not found');
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Template name is required');
    const id = this.newId();
    await this.write(async () => {
      await this.insert('template', id, { name: trimmed });
      for (const e of w.exercises) {
        const last = e.sets[e.sets.length - 1];
        await this.addTemplateExerciseRaw(id, e.exerciseId, {
          plannedSets: Math.max(1, e.sets.length),
          targetReps: last?.reps || null,
          targetWeightKg: last?.weightKg || null,
        });
      }
    });
    return id;
  }

  async getWorkoutDetail(id: string): Promise<WorkoutDetail | null> {
    const w = await this.getOne<Workout>('workout', id);
    if (!w) return null;
    const [detail] = await this.loadDetails([w]);
    return detail ?? null;
  }

  private async loadDetails(workouts: Workout[]): Promise<WorkoutDetail[]> {
    if (!workouts.length) return [];
    const exercises = new Map((await this.db.all<Row>('SELECT * FROM exercises')).map((r) => [r.id as string, this.fromRow<Exercise>('exercise', r)]));
    const ids = workouts.map((w) => w.id);
    const byWorkout = new Map<string, WorkoutDetail['exercises']>();
    const weById = new Map<string, WorkoutDetail['exercises'][number]>();
    // Chunk to stay under SQLite's parameter limit.
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const ph = chunk.map(() => '?').join(',');
      const wes = await this.getMany<WorkoutExercise>('workoutExercise', `workout_id IN (${ph})`, chunk);
      for (const we of wes) {
        const exercise = exercises.get(we.exerciseId) ?? {
          id: we.exerciseId,
          name: '?',
          muscleGroup: 'core' as const,
          equipment: 'other' as const,
          isCustom: true,
        };
        const item = { ...we, exercise, sets: [] as WorkoutSet[] };
        weById.set(we.id, item);
        const list = byWorkout.get(we.workoutId) ?? [];
        list.push(item);
        byWorkout.set(we.workoutId, list);
      }
      const sets = await this.getMany<WorkoutSet>(
        'set',
        `workout_exercise_id IN (SELECT id FROM workout_exercises WHERE deleted = 0 AND workout_id IN (${ph}))`,
        chunk,
      );
      for (const s of sets) weById.get(s.workoutExerciseId)?.sets.push(s);
    }
    return workouts.map((w) => ({ ...w, exercises: byWorkout.get(w.id) ?? [] }));
  }

  /** FR-21: past workouts, newest first. */
  async listWorkouts(limit = 50, offset = 0): Promise<WorkoutSummary[]> {
    const rows = await this.db.all<Row>(
      `SELECT w.*,
         (SELECT COUNT(*) FROM workout_exercises we WHERE we.workout_id = w.id AND we.deleted = 0) AS ex_count,
         (SELECT COUNT(*) FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
            WHERE we.workout_id = w.id AND we.deleted = 0 AND s.deleted = 0) AS set_count,
         (SELECT GROUP_CONCAT(name, '|') FROM (SELECT e.name FROM workout_exercises we JOIN exercises e ON e.id = we.exercise_id
            WHERE we.workout_id = w.id AND we.deleted = 0 ORDER BY we.position)) AS names
       FROM workouts w WHERE w.deleted = 0 AND w.status = 'finished'
       ORDER BY w.started_at DESC LIMIT ? OFFSET ?`,
      [limit, offset],
    );
    return rows.map((r) => ({
      ...this.fromRow<Workout>('workout', r),
      exerciseCount: r.ex_count as number,
      setCount: r.set_count as number,
      exerciseNames: r.names ? String(r.names).split('|') : [],
    }));
  }

  /** All finished workouts with sets, for statistics (TR-5). Optionally only since a timestamp. */
  async loadFinishedWorkouts(since?: number): Promise<WorkoutDetail[]> {
    const workouts = await this.getMany<Workout>(
      'workout',
      "status = 'finished' AND started_at >= ?",
      [since ?? 0],
      'started_at',
    );
    return this.loadDetails(workouts);
  }

  /** FR-22: every finished workout that included the exercise, newest first. */
  async getExerciseHistory(exerciseId: string): Promise<Array<{ workout: Workout; sets: WorkoutSet[]; notes: string | null }>> {
    const workouts = await this.getMany<Workout>(
      'workout',
      `status = 'finished' AND id IN (SELECT workout_id FROM workout_exercises WHERE exercise_id = ? AND deleted = 0)`,
      [exerciseId],
      'started_at DESC',
    );
    const details = await this.loadDetails(workouts);
    return details.map((d) => {
      const items = d.exercises.filter((e) => e.exerciseId === exerciseId);
      return {
        workout: d,
        sets: items.flatMap((e) => e.sets),
        notes: items.map((e) => e.notes).filter(Boolean).join('\n') || null,
      };
    });
  }

  /** Exercises that appear in at least one finished workout, for the statistics picker. */
  async listUsedExercises(): Promise<Exercise[]> {
    const rows = await this.db.all<Row>(
      `SELECT DISTINCT e.* FROM exercises e JOIN workout_exercises we ON we.exercise_id = e.id
       JOIN workouts w ON w.id = we.workout_id
       WHERE we.deleted = 0 AND w.deleted = 0 AND w.status = 'finished' ORDER BY e.name COLLATE NOCASE`,
    );
    return rows.map((r) => this.fromRow<Exercise>('exercise', r));
  }

  // ---------------------------------------------------------------- bodyweight (FR-26)

  async listBodyweights(): Promise<BodyweightEntry[]> {
    return this.getMany<BodyweightEntry>('bodyweight', '1 = 1', [], 'date DESC');
  }

  /** One entry per date: logging again on the same date replaces it. */
  async logBodyweight(date: string, weightKg: number): Promise<void> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Invalid date');
    if (!(weightKg > 0 && weightKg < 1000)) throw new Error('Invalid weight');
    await this.write(async () => {
      const existing = await this.db.get<{ id: string }>('SELECT id FROM bodyweights WHERE date = ? AND deleted = 0', [date]);
      if (existing) await this.update('bodyweight', existing.id, { weightKg });
      else await this.insert('bodyweight', this.newId(), { date, weightKg });
    });
  }

  async deleteBodyweight(id: string): Promise<void> {
    await this.write(() => this.softDelete('bodyweight', 'id = ?', [id]));
  }

  // ---------------------------------------------------------------- settings (FR-33)

  async getSettings(): Promise<Settings> {
    const s = await this.getOne<Settings & { id: string }>('settings', SETTINGS_ID);
    if (!s) return { ...DEFAULT_SETTINGS };
    return {
      units: s.units ?? DEFAULT_SETTINGS.units,
      restTimerEnabled: s.restTimerEnabled ?? DEFAULT_SETTINGS.restTimerEnabled,
      restTimerSeconds: s.restTimerSeconds ?? DEFAULT_SETTINGS.restTimerSeconds,
    };
  }

  async updateSettings(patch: Partial<Settings>): Promise<void> {
    await this.write(async () => {
      const exists = await this.db.get('SELECT id FROM settings WHERE id = ?', [SETTINGS_ID]);
      if (!exists) {
        await this.insert('settings', SETTINGS_ID, { ...DEFAULT_SETTINGS, ...patch });
        return;
      }
      const merged = { ...(await this.getSettings()), ...patch };
      await this.db.run(
        'UPDATE settings SET units = ?, rest_timer_enabled = ?, rest_timer_seconds = ?, deleted = 0, updated_at = ?, dirty = 1 WHERE id = ?',
        [merged.units, merged.restTimerEnabled ? 1 : 0, merged.restTimerSeconds, this.now(), SETTINGS_ID],
      );
    });
  }

  // ---------------------------------------------------------------- sync support

  /** Dirty rows, parents first, as push changes. */
  async getDirtyChanges(limit: number): Promise<Array<PushChange & { localUpdatedAt: number }>> {
    const out: Array<PushChange & { localUpdatedAt: number }> = [];
    for (const def of Object.values(ENTITIES)) {
      if (out.length >= limit) break;
      const rows = await this.db.all<Row>(
        `SELECT * FROM ${def.table} WHERE dirty = 1 ${def.syncWhere ? `AND ${def.syncWhere}` : ''} ORDER BY updated_at LIMIT ?`,
        [limit - out.length],
      );
      for (const r of rows) {
        const deleted = r.deleted === 1;
        const entity = this.fromRow<Row>(def.type, r);
        delete entity.id;
        out.push({
          type: def.type,
          id: r.id as string,
          updatedAt: r.updated_at as number,
          localUpdatedAt: r.updated_at as number,
          deleted,
          baseVersion: r.server_version as number,
          data: deleted ? null : entity,
        });
      }
    }
    return out;
  }

  /** Marks a pushed row clean, unless it was edited again while the push was in flight. */
  async markPushed(type: EntityType, id: string, pushedUpdatedAt: number, version: number): Promise<void> {
    await this.db.run(
      `UPDATE ${ENTITIES[type].table} SET server_version = ?, dirty = CASE WHEN updated_at = ? THEN 0 ELSE dirty END WHERE id = ?`,
      [version, pushedUpdatedAt, id],
    );
  }

  /**
   * Applies a record from the server. Local unsynced edits are kept (they'll be pushed next and the
   * server resolves the conflict), unless `force` is set because the server already rejected them.
   */
  async applyRemote(record: ServerRecord, opts: { force?: boolean; ifLocalUpdatedAt?: number } = {}): Promise<void> {
    const def = ENTITIES[record.type];
    if (!def) return;
    const local = await this.db.get<{ dirty: number; updated_at: number }>(
      `SELECT dirty, updated_at FROM ${def.table} WHERE id = ?`,
      [record.id],
    );
    if (local?.dirty === 1) {
      if (!opts.force) return;
      if (opts.ifLocalUpdatedAt !== undefined && local.updated_at !== opts.ifLocalUpdatedAt) return;
    }
    if (!local && record.deleted) return;
    if (record.deleted || !record.data) {
      await this.db.run(`UPDATE ${def.table} SET deleted = 1, dirty = 0, server_version = ?, updated_at = ? WHERE id = ?`, [
        record.version,
        record.updatedAt,
        record.id,
      ]);
      return;
    }
    const { cols, values } = this.toParams(record.type, record.data);
    const all = ['id', ...cols, 'updated_at', 'deleted', 'dirty', 'server_version'];
    await this.db.run(
      `INSERT INTO ${def.table} (${all.join(', ')}) VALUES (${all.map(() => '?').join(', ')})
       ON CONFLICT(id) DO UPDATE SET ${all
         .slice(1)
         .map((c) => `${c} = excluded.${c}`)
         .join(', ')}`,
      [record.id, ...values, record.updatedAt, 0, 0, record.version],
    );
  }

  async countDirty(): Promise<number> {
    let n = 0;
    for (const def of Object.values(ENTITIES)) {
      const row = await this.db.get<{ n: number }>(
        `SELECT COUNT(*) AS n FROM ${def.table} WHERE dirty = 1 ${def.syncWhere ? `AND ${def.syncWhere}` : ''}`,
      );
      n += row?.n ?? 0;
    }
    return n;
  }

  /** Marks every row dirty, e.g. when a device's local data is first attached to an account. */
  async markAllDirty(): Promise<void> {
    await this.write(async () => {
      for (const def of Object.values(ENTITIES)) {
        await this.db.run(
          `UPDATE ${def.table} SET dirty = 1, server_version = 0 ${def.syncWhere ? `WHERE ${def.syncWhere}` : ''}`,
        );
      }
    });
  }

  /** Deletes all user data on the device (sign-out, account deletion) and restores defaults. */
  async clearAllData(): Promise<void> {
    await this.write(async () => {
      for (const def of Object.values(ENTITIES)) await this.db.run(`DELETE FROM ${def.table}`);
      await this.db.run("DELETE FROM meta WHERE key != 'deviceId'");
      await this.seedBuiltIns();
      await this.insert('settings', SETTINGS_ID, { ...DEFAULT_SETTINGS }, { dirty: false, updatedAt: 0 });
    });
  }

  /** Everything the user has stored, for CSV export (FR-34). */
  async exportRows() {
    const workouts = await this.loadFinishedWorkouts();
    const bodyweights = await this.listBodyweights();
    const templates = await Promise.all((await this.listTemplates()).map((t) => this.getTemplate(t.id)));
    const customExercises = (await this.listExercises()).filter((e) => e.isCustom);
    return {
      workouts,
      bodyweights,
      templates: templates.filter((t): t is TemplateDetail => t !== null),
      customExercises,
      settings: await this.getSettings(),
    };
  }
}
