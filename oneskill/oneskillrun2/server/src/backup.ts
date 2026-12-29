/**
 * NFR-15: consistent online backup of the database (`VACUUM INTO`).
 * Run on a schedule (e.g. cron: `0 3 * * * cd server && npm run backup`).
 * Restore: stop the server, copy a backup file over DATABASE_PATH, start the server.
 * Data inside is still encrypted with DATA_ENCRYPTION_KEY, so back the key up separately.
 */
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadConfig } from './config.ts';
import { openDb } from './db.ts';

const config = loadConfig();
const db = openDb(config.databasePath);
mkdirSync(config.backupDir, { recursive: true });
const file = resolve(join(config.backupDir, `gymlog-${new Date().toISOString().replace(/[:.]/g, '-')}.db`));
db.prepare('VACUUM INTO ?').run(file);
console.log(`Backup written to ${file}`);
