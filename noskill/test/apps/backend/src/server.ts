import { buildApp } from './app';
import { loadConfig } from './config';
import { openDatabase } from './db';

const config = loadConfig();
const db = await openDatabase(config);
const app = await buildApp({ config, db });
if (!config.DATABASE_URL) app.log.warn('DATABASE_URL not set: using embedded PGlite database (development only)');

const shutdown = async () => {
  await app.close();
  await db.close();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

await app.listen({ host: config.HOST, port: config.PORT });
