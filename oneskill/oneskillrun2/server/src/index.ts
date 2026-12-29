import { createServer as createHttps } from 'node:https';
import { createServer as createHttp } from 'node:http';
import { readFileSync } from 'node:fs';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDb } from './db.ts';
import { ConsoleMailer } from './mailer.ts';

const config = loadConfig();
const db = openDb(config.databasePath);
const app = createApp({ config, db, mailer: new ConsoleMailer() });

const tls = config.tlsCertFile && config.tlsKeyFile;
const server = tls
  ? createHttps({ cert: readFileSync(config.tlsCertFile!), key: readFileSync(config.tlsKeyFile!) }, app)
  : createHttp(app);

if (config.production && !tls) {
  console.warn('[server] Running without TLS: terminate HTTPS at a reverse proxy (NFR-17).');
}

server.listen(config.port, () => {
  console.log(`[server] GymLog API listening on ${tls ? 'https' : 'http'}://localhost:${config.port}`);
  console.log(`[server] mail=${config.mailMode} oauth=${config.oauthMode} db=${config.databasePath}`);
});

process.on('uncaughtException', (e) => {
  console.error(JSON.stringify({ level: 'fatal', error: e.message, stack: e.stack }));
});
