import type { AddressInfo } from 'node:net';
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app.ts';
import { loadConfig, type Config } from '../src/config.ts';
import { openDb } from '../src/db.ts';
import { MemoryMailer } from '../src/mailer.ts';

export async function startTestServer(overrides: Partial<Config> = {}, clock?: { now: number }) {
  const config = loadConfig({ NODE_ENV: 'test', OAUTH_MODE: 'mock' } as NodeJS.ProcessEnv, {
    databasePath: ':memory:',
    encryptionKey: randomBytes(32),
    authRateLimit: 1000,
    ...overrides,
  });
  const db = openDb(':memory:');
  const mailer = new MemoryMailer();
  const app = createApp({ config, db, mailer, now: clock ? () => clock.now : Date.now, log: () => {} });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  async function call(method: string, path: string, body?: unknown, token?: string) {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await res.json().catch(() => null)) as any;
    return { status: res.status, body: json };
  }

  return { base, db, mailer, config, call, close: () => new Promise((r) => server.close(r)) };
}
