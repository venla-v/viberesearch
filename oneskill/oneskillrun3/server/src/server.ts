import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDatabase } from './db.ts';

const config = loadConfig();
const db = openDatabase(config.databasePath);
const app = createApp(db, config);

app.listen(config.port, () => {
  console.log(`LiftLog API listening on http://localhost:${config.port} (db: ${config.databasePath})`);
  if (!config.production) console.log('Emails (password reset) are printed to this console.');
});

process.on('uncaughtException', (err) => {
  console.error(JSON.stringify({ level: 'fatal', message: err.message, stack: err.stack }));
  process.exit(1);
});
