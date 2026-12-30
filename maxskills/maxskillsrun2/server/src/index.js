import { existsSync } from 'node:fs';
import { createApp } from './app.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const DEV_KEY = '0'.repeat(64);
const dataKey = process.env.DATA_KEY || DEV_KEY;
if (dataKey === DEV_KEY) console.warn('DATA_KEY not set: using the insecure development key. Set it in .env for real data.');

const { app } = createApp({
  dbPath: process.env.DB_PATH ?? 'data.sqlite',
  dataKey,
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
});
const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => console.log(`Workout API listening on http://localhost:${port}`));
