// Restores a backup made by backup.ts. Stop the server first.
// Usage: npm run restore -- <backup-file>

import { copyFileSync, existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

if (existsSync('.env')) process.loadEnvFile('.env');

const source = process.argv[2];
if (!source || !existsSync(source)) {
  console.error('Usage: npm run restore -- <backup-file>');
  process.exit(1);
}
const check = new DatabaseSync(resolve(source), { readOnly: true });
const ok = check.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
check.close();
if (ok.integrity_check !== 'ok') {
  console.error('Backup failed integrity check; not restoring.');
  process.exit(1);
}
const dbPath = resolve(process.env.DATABASE_PATH ?? 'data/workout.db');
for (const suffix of ['-wal', '-shm']) rmSync(dbPath + suffix, { force: true });
copyFileSync(resolve(source), dbPath);
console.log(`Restored ${source} -> ${dbPath}`);
