// NFR-15: consistent online backup of the database. Restore = stop server, copy the backup over data/gym.sqlite.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dataDir = path.resolve(process.env.DATA_DIR || 'data');
const dir = path.join(dataDir, 'backups');
fs.mkdirSync(dir, { recursive: true });
const target = path.join(dir, `gym-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
new DatabaseSync(path.join(dataDir, 'gym.sqlite')).exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
console.log(`Backup written to ${target}`);
