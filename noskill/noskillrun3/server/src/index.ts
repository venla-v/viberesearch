import { existsSync } from 'node:fs';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDatabase } from './db.ts';
import { createMailer } from './mailer.ts';

if (existsSync('.env')) process.loadEnvFile('.env');

const config = loadConfig();
const db = openDatabase(config.databasePath);
const app = createApp({ db, config, mailer: createMailer(config.mailTransport) });

const server = app.listen(config.port, () => {
  console.log(`Workout API listening on http://localhost:${config.port} (${config.env})`);
  console.log(`Database: ${config.databasePath}`);
  if (config.mockOAuth) console.log('Mock Apple/Google sign-in is ENABLED (development only).');
  if (config.mailTransport === 'console') console.log('Emails are printed to this console (local stand-in).');
});

process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
process.on('uncaughtException', (e) => console.error('[uncaughtException]', e));

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
