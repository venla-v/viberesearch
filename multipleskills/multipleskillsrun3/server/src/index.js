import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createApp } from './app.js';

if (fs.existsSync('.env')) process.loadEnvFile('.env');

const dataDir = path.resolve(process.env.DATA_DIR || 'data');
fs.mkdirSync(dataDir, { recursive: true });

let dataKey = process.env.DATA_KEY;
if (!dataKey) {
  // Dev convenience only: production must set DATA_KEY (see .env.example).
  const keyFile = path.join(dataDir, 'dev-data.key');
  if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  dataKey = fs.readFileSync(keyFile, 'utf8').trim();
  console.warn(`DATA_KEY not set; using development key in ${keyFile}`);
}

// shortcut: emails are printed to the console; plug an SMTP/API mailer in here for production.
const sendMail = async (to, subject, text) => console.log(`\n=== EMAIL to ${to} ===\nSubject: ${subject}\n${text}\n=====================\n`);

const { server } = createApp({ dbPath: path.join(dataDir, 'gym.sqlite'), dataKey, sendMail });
const port = Number(process.env.PORT || 4000);
server.listen(port, () => console.log(`Gym API listening on http://localhost:${port}`));
