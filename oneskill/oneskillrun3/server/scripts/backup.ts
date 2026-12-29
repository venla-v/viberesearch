/**
 * NFR-15: consistent online backup of the SQLite database.
 * Usage: npm run backup [-- target-dir]. Restore by stopping the server and copying the
 * backup file over DATABASE_PATH. Backups stay encrypted at the record level; keep the
 * DATA_ENCRYPTION_KEY safe separately, or backups cannot be read.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { loadConfig } from '../src/config.ts';

const config = loadConfig();
const dir = process.argv[2] ?? path.join(path.dirname(config.databasePath), 'backups');
fs.mkdirSync(dir, { recursive: true });
const target = path.join(dir, `liftlog-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
const db = new DatabaseSync(config.databasePath);
db.prepare('VACUUM INTO ?').run(target);
db.close();
console.log(`Backup written to ${target}`);
