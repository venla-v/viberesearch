import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Config } from './config.ts';

export type Provider = 'google' | 'apple';

export interface VerifiedIdentity {
  provider: Provider;
  subject: string;
  email: string;
}

const ISSUERS: Record<Provider, { jwks: string; issuer: string[] }> = {
  google: { jwks: 'https://www.googleapis.com/oauth2/v3/certs', issuer: ['https://accounts.google.com', 'accounts.google.com'] },
  apple: { jwks: 'https://appleid.apple.com/auth/keys', issuer: ['https://appleid.apple.com'] },
};

const jwksCache = new Map<Provider, ReturnType<typeof createRemoteJWKSet>>();

/**
 * Verifies an ID token from Sign in with Apple / Google (NFR-20).
 * - mode "real": verifies signature, issuer and audience against the provider's public keys.
 * - mode "mock": local stand-in; accepts tokens of the form "mock:<email>" from the app's dev buttons.
 */
export async function verifyIdToken(cfg: Config, provider: Provider, idToken: string): Promise<VerifiedIdentity> {
  if (cfg.oauthMode === 'off') throw new Error('Social sign-in is disabled');
  if (cfg.oauthMode === 'mock') {
    const m = /^mock:(.+@.+)$/.exec(idToken);
    if (!m) throw new Error('Invalid mock token');
    const email = m[1].toLowerCase();
    return { provider, subject: `mock-${email}`, email };
  }
  const audience = provider === 'google' ? cfg.googleClientIds : cfg.appleClientIds;
  if (audience.length === 0) throw new Error(`${provider} sign-in is not configured`);
  let jwks = jwksCache.get(provider);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(ISSUERS[provider].jwks));
    jwksCache.set(provider, jwks);
  }
  const { payload } = await jwtVerify(idToken, jwks, { issuer: ISSUERS[provider].issuer, audience });
  if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') throw new Error('Token lacks subject/email');
  if (payload.email_verified === false || payload.email_verified === 'false') throw new Error('Email not verified');
  return { provider, subject: payload.sub, email: payload.email.toLowerCase() };
}
