// Creates a consistent snapshot of the SQLite database (NFR-15). Schedule with cron in production.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dbPath = process.env.DATABASE_PATH || './data/workout.db';
const dir = process.env.BACKUP_DIR || './backups';
fs.mkdirSync(dir, { recursive: true });
const target = path.join(dir, `workout-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
const db = new DatabaseSync(dbPath);
db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
db.close();
console.log(`Backup written to ${target}`);
