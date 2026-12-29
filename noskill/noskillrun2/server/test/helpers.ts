import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { openDb } from '../src/db.ts';
import { ConsoleMailer } from '../src/mailer.ts';

export async function startTestServer(overrides: Partial<Config> = {}) {
  const config = loadConfig({ env: 'test', databasePath: ':memory:', encryptionKey: crypto.randomBytes(32), ...overrides });
  const db = openDb(':memory:');
  const mailer = new ConsoleMailer(true);
  const server: Server = createApp(db, config, mailer).listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  async function call(method: string, path: string, body?: unknown, token?: string) {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }
  async function register(email: string, password = 'password123') {
    const r = await call('POST', '/auth/register', { email, password });
    return r.body.token as string;
  }
  return { db, config, mailer, call, register, close: () => new Promise((r) => server.close(r)) };
}
