import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDatabase } from './db.ts';
import { createConsoleMailer } from './mailer.ts';

const config = loadConfig();
const db = openDatabase(config.databasePath);
const app = createApp({ config, db, mailer: createConsoleMailer() });

const server = app.listen(config.port, () => {
  console.log(`Workout API listening on http://localhost:${config.port}`);
  console.log(`Database: ${config.databasePath}`);
  if (config.mockPlatformSignIn) console.log('Mock Apple/Google sign-in is ENABLED (development only).');
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
