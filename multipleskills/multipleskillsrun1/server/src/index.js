import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createApp } from './app.js';

const port = Number(process.env.PORT) || 4000;
const dataDir = process.env.DATA_DIR || new URL('../data/', import.meta.url).pathname;
mkdirSync(dataDir, { recursive: true });

let key = process.env.DATA_KEY;
if (!key) {
  // Dev convenience only: generate a local key so a fresh clone starts. Set DATA_KEY in production.
  const f = `${dataDir}/dev-data-key`;
  if (!existsSync(f)) writeFileSync(f, randomBytes(32).toString('hex'), { mode: 0o600 });
  key = readFileSync(f, 'utf8').trim();
  console.warn('DATA_KEY not set; using a generated development key in', f);
}
const dataKey = Buffer.from(key, 'hex');
if (dataKey.length !== 32) throw new Error('DATA_KEY must be 64 hex characters (32 bytes).');

// Local stand-in for an email provider: emails are printed to the console.
const sendMail = (to, subject, body) => console.log(`\n=== EMAIL to ${to} ===\nSubject: ${subject}\n${body}\n=====================\n`);

const { app } = createApp({ dbPath: `${dataDir}/workout.db`, dataKey, sendMail });
app.listen(port, () => console.log(`Workout API listening on http://localhost:${port}`));
