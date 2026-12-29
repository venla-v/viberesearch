/** NFR-15: online backup of the database (safe while the server runs). */
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../src/config.ts';
import { openDb } from '../src/db.ts';

const config = loadConfig();
const dir = path.resolve(process.env.BACKUP_DIR ?? path.join(config.dataDir, 'backups'));
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `liftlog-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
const db = openDb(config.dbPath);
db.prepare('VACUUM INTO ?').run(file);
db.close();
console.log(`Backup written to ${file}`);
console.log('Note: record payloads stay encrypted; keep DATA_ENCRYPTION_KEY (or data/dev-encryption.key) to restore.');
