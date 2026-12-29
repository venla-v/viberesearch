/** NFR-15: restore a backup. Stop the server first. Usage: npm run restore -- <backup-file> */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { loadConfig } from '../src/config.ts';

const src = process.argv[2];
if (!src || !fs.existsSync(src)) {
  console.error('Usage: npm run restore -- <path to backup .sqlite>');
  process.exit(1);
}
const check = new DatabaseSync(src, { readOnly: true });
const ok = (check.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check;
check.close();
if (ok !== 'ok') {
  console.error(`Backup failed integrity check: ${ok}`);
  process.exit(1);
}
const config = loadConfig();
if (fs.existsSync(config.dbPath)) {
  const keep = `${config.dbPath}.before-restore-${Date.now()}`;
  fs.renameSync(config.dbPath, keep);
  for (const ext of ['-wal', '-shm']) if (fs.existsSync(config.dbPath + ext)) fs.rmSync(config.dbPath + ext);
  console.log(`Previous database moved to ${keep}`);
}
fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
fs.copyFileSync(src, config.dbPath);
console.log(`Restored ${src} → ${config.dbPath}`);
