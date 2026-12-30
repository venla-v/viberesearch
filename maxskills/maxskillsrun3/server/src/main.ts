import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { createApp } from './app.ts';

mkdirSync('data', { recursive: true });
// shortcut: without DATA_KEY a per-machine dev key is generated in data/; production must set DATA_KEY from a secret store.
let key = process.env.DATA_KEY;
if (!key) {
  if (!existsSync('data/dev.key')) writeFileSync('data/dev.key', randomBytes(32).toString('hex'), { mode: 0o600 });
  key = readFileSync('data/dev.key', 'utf8').trim();
  console.warn('DATA_KEY not set: using development key in data/dev.key');
}
const dataKey = Buffer.from(key, 'hex');
if (dataKey.length !== 32) throw new Error('DATA_KEY must be 64 hex characters (32 bytes)');

const { server } = createApp({
  dbPath: process.env.DB_PATH ?? 'data/workout.db',
  dataKey,
  sessionIdleDays: Number(process.env.SESSION_IDLE_DAYS ?? 30),
  mockOAuth: (process.env.MOCK_OAUTH ?? (process.env.NODE_ENV === 'production' ? '0' : '1')) === '1',
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
});
const port = Number(process.env.PORT ?? 4000);
server.listen(port, () => console.log(`Workout API listening on http://localhost:${port}`));
