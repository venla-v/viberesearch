import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 4000);
const dbPath = process.env.DB_PATH ?? './data/workout.db';
if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });

// Local stand-in for an email provider: reset emails are printed to the console.
const sendEmail = ({ to, subject, text }) => console.log(`\n--- EMAIL to ${to} ---\n${subject}\n${text}\n---------------------\n`);

createApp({ dbPath, sendEmail, corsOrigin: process.env.CORS_ORIGIN?.split(',') }).listen(port, () =>
  console.log(`Workout API listening on http://localhost:${port}`),
);
