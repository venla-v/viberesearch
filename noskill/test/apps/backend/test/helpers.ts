import { randomUUID } from 'node:crypto';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';
import { LocalStore, SyncEngine, type SyncRequest, type SyncResponse } from '@gym/core';
import { nodeSqliteDb } from '@gym/core/src/testing/nodeSqlite';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { migrate, pgliteDatabase } from '../src/db';

export async function testApp(env: Record<string, string> = {}) {
  const config = loadConfig({ APP_ENV: 'test', APPLE_CLIENT_IDS: 'com.example.gymlog', GOOGLE_CLIENT_IDS: 'google-client-id', ...env });
  const db = await pgliteDatabase();
  await migrate(db);
  const mails: Array<{ to: string; subject: string; text: string }> = [];
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk: JWK = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256' };
  const keyset = createLocalJWKSet({ keys: [jwk] });
  const app = await buildApp({
    config,
    db,
    logger: false,
    mailer: { send: async (to, subject, text) => void mails.push({ to, subject, text }) },
    jwks: { apple: keyset, google: keyset },
  });

  async function idToken(provider: 'apple' | 'google', claims: Record<string, unknown>) {
    return new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setIssuer(provider === 'apple' ? 'https://appleid.apple.com' : 'https://accounts.google.com')
      .setAudience(provider === 'apple' ? 'com.example.gymlog' : 'google-client-id')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);
  }

  async function register(email = `${randomUUID()}@example.com`, password = 'correct horse battery') {
    const res = await app.inject({ method: 'POST', url: '/v1/auth/register', payload: { email, password, consent: true } });
    if (res.statusCode !== 201) throw new Error(`register failed: ${res.body}`);
    return { email, password, ...(res.json() as { accessToken: string; refreshToken: string; user: { id: string } }) };
  }

  function transport(getToken: () => string) {
    return async (request: SyncRequest): Promise<SyncResponse> => {
      const res = await app.inject({ method: 'POST', url: '/v1/sync', headers: { authorization: `Bearer ${getToken()}` }, payload: request });
      if (res.statusCode !== 200) throw new Error(`sync failed ${res.statusCode}: ${res.body}`);
      return res.json();
    };
  }

  /** A simulated phone: its own SQLite database, store and sync engine. */
  async function device(getToken: () => string, now?: () => number) {
    const store = new LocalStore(nodeSqliteDb(), { newId: randomUUID, now });
    await store.init();
    return { store, sync: new SyncEngine(store, transport(getToken)) };
  }

  return { app, db, config, mails, register, idToken, device, close: async () => { await app.close(); await db.close(); } };
}

export type TestApp = Awaited<ReturnType<typeof testApp>>;
