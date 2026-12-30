import { createServer } from 'node:http';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDatabase } from './db.ts';

const config = loadConfig();
const db = openDatabase(config.databasePath);
const server = createServer(createApp(config, db));
server.listen(config.port, () => {
  console.log(`GymLog API listening on http://localhost:${config.port}`);
  if (config.mockOAuth) console.log('[auth] Mock Apple/Google sign-in is ENABLED (development only).');
  console.log('[mail] Emails are printed to this console.');
});
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => server.close(() => { db.close(); process.exit(0); }));
}
