// Online backup of the SQLite database (NFR-15). Restore by stopping the server and
// copying a backup file over DATABASE_PATH. Backups stay encrypted at field level.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dbPath = process.env.DATABASE_PATH || './data/gymlog.db';
const dir = resolve(process.env.BACKUP_DIR || './backups');
mkdirSync(dir, { recursive: true });
const file = resolve(dir, `gymlog-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
const db = new DatabaseSync(dbPath);
db.prepare('VACUUM INTO ?').run(file);
db.close();
console.log(`Backup written to ${file}`);
