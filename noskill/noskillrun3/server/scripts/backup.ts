// Creates a consistent online backup of the SQLite database (NFR-15).
// Usage: npm run backup [-- <output-dir>]. Schedule it (e.g. cron) in production.
// Records stay encrypted in the backup; keep DATA_ENCRYPTION_KEY separately.

import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

if (existsSync('.env')) process.loadEnvFile('.env');

const dbPath = resolve(process.env.DATABASE_PATH ?? 'data/workout.db');
const outDir = resolve(process.argv[2] ?? 'backups');
if (!existsSync(dbPath)) {
  console.error(`Database not found: ${dbPath}`);
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const target = join(outDir, `workout-${stamp}.db`);
const db = new DatabaseSync(dbPath);
db.prepare('VACUUM INTO ?').run(target);
db.close();
console.log(`Backup written to ${target}`);
