// Restores a backup made by scripts/backup.ts. Stop the server first.
// Usage: npm run restore -- backups/workout-<timestamp>.db
import fs from 'node:fs';

const source = process.argv[2];
const dbPath = process.env.DATABASE_PATH || './data/workout.db';
if (!source || !fs.existsSync(source)) {
  console.error('Usage: npm run restore -- <backup file>');
  process.exit(1);
}
for (const suffix of ['-wal', '-shm']) fs.rmSync(dbPath + suffix, { force: true });
fs.copyFileSync(source, dbPath);
console.log(`Restored ${source} to ${dbPath}`);
