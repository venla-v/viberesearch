/**
 * Consistent online backup of the database (NFR-15): `npm run backup [target-dir]`.
 * Run it from cron (e.g. hourly) in production and ship the file to EU storage.
 * Restore: stop the server and replace DATABASE_PATH with a backup file.
 * Data inside the backup stays encrypted with DATA_ENCRYPTION_KEY; keep the key separately.
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { loadConfig } from './config.ts';

const config = loadConfig();
const dir = resolve(process.argv[2] ?? resolve(import.meta.dirname, '..', '.data', 'backups'));
mkdirSync(dir, { recursive: true });
const target = resolve(dir, `workout-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
const db = new DatabaseSync(config.databasePath);
await backup(db, target);
db.close();
console.log(`Backup written to ${target}`);
