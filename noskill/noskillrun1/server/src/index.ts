import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDb } from './db.ts';
import { createCipher, resolveEncryptionKey } from './security.ts';

const config = loadConfig();
const production = process.env.NODE_ENV === 'production';
if (production && config.mockOAuth) {
  console.error('AUTH_MOCK_OAUTH must not be enabled in production');
  process.exit(1);
}
const db = openDb(config.dbPath);
const cipher = createCipher(resolveEncryptionKey(config.encryptionKey, config.dataDir, production));
const app = createApp({ db, config, cipher });

// TLS (NFR-17): serve HTTPS directly when a certificate is configured;
// otherwise run plain HTTP for local development or behind a TLS proxy.
const server =
  config.tlsCertFile && config.tlsKeyFile
    ? https.createServer({ cert: fs.readFileSync(config.tlsCertFile), key: fs.readFileSync(config.tlsKeyFile) }, app)
    : http.createServer(app);

server.listen(config.port, () => {
  const scheme = config.tlsCertFile ? 'https' : 'http';
  console.log(`LiftLog API listening on ${scheme}://localhost:${config.port}`);
  console.log(`Database: ${config.dbPath}`);
  if (config.mockOAuth) console.log('Mock Apple/Google sign-in is ENABLED (development only)');
});

process.on('uncaughtException', (err) => console.error('[uncaught]', err));
process.on('unhandledRejection', (err) => console.error('[unhandled]', err));
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    server.close();
    db.close();
    process.exit(0);
  });
}
