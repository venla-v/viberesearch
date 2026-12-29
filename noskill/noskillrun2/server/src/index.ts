import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDb } from './db.ts';
import { ConsoleMailer } from './mailer.ts';

const config = loadConfig();
const db = openDb(config.databasePath);
const app = createApp(db, config, new ConsoleMailer());

app.listen(config.port, () => {
  console.log(`[server] ${config.env} API listening on http://localhost:${config.port}`);
  if (config.mockProviders) console.log('[server] Mock Apple/Google sign-in stand-in is ENABLED');
});
