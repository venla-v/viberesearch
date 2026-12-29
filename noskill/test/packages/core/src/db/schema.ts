import { ENTITIES, ENTITY_TYPES } from '../sync/entities';
import type { SqlDb } from './adapter';

const SQL_TYPE = { text: 'TEXT', int: 'INTEGER', real: 'REAL', bool: 'INTEGER' } as const;

function entityTables(): string {
  return ENTITY_TYPES.map((type) => {
    const def = ENTITIES[type];
    // Data columns are nullable at SQL level so tombstones from other devices can be stored;
    // validation happens in the store and in the shared zod schemas.
    const cols = def.fields.map((f) => `${f.col} ${SQL_TYPE[f.kind]}`).join(',\n  ');
    return `CREATE TABLE IF NOT EXISTS ${def.table} (
  id TEXT PRIMARY KEY NOT NULL,
  ${cols},
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  dirty INTEGER NOT NULL DEFAULT 1,
  server_version INTEGER NOT NULL DEFAULT 0
);`;
  }).join('\n');
}

/** Ordered migrations; index + 1 is the schema version stored in PRAGMA user_version. */
export const MIGRATIONS: Array<() => string> = [
  () => `
${entityTables()}
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT);
CREATE INDEX IF NOT EXISTS idx_workouts_status ON workouts(status, started_at);
CREATE INDEX IF NOT EXISTS idx_we_workout ON workout_exercises(workout_id);
CREATE INDEX IF NOT EXISTS idx_we_exercise ON workout_exercises(exercise_id);
CREATE INDEX IF NOT EXISTS idx_sets_we ON sets(workout_exercise_id);
CREATE INDEX IF NOT EXISTS idx_te_template ON template_exercises(template_id);
CREATE INDEX IF NOT EXISTS idx_bw_date ON bodyweights(date);
`,
];

export async function migrate(db: SqlDb): Promise<void> {
  const row = await db.get<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let v = current; v < MIGRATIONS.length; v++) {
    await db.transaction(async () => {
      await db.exec(MIGRATIONS[v]!());
      await db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
}
