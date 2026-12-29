import { createRemoteJWKSet, jwtVerify } from 'jose';
import { createHash } from 'node:crypto';
import { HttpError } from './auth';
import type { Context } from './context';

export const APPLE_JWKS_URL = 'https://appleid.apple.com/auth/keys';
export const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

export function remoteJwks() {
  return { apple: createRemoteJWKSet(new URL(APPLE_JWKS_URL)), google: createRemoteJWKSet(new URL(GOOGLE_JWKS_URL)) };
}

export interface OAuthIdentity {
  sub: string;
  email: string | null;
  emailVerified: boolean;
}

/** Verifies a Sign in with Apple / Google ID token (NFR-20) against the provider's public keys. */
export async function verifyOAuthToken(
  ctx: Context,
  provider: 'apple' | 'google',
  idToken: string,
  nonce?: string,
): Promise<OAuthIdentity> {
  const audience = provider === 'apple' ? ctx.config.APPLE_CLIENT_IDS : ctx.config.GOOGLE_CLIENT_IDS;
  if (!audience.length) throw new HttpError(501, 'provider_not_configured');
  const issuer = provider === 'apple' ? 'https://appleid.apple.com' : ['https://accounts.google.com', 'accounts.google.com'];
  let payload;
  try {
    ({ payload } = await jwtVerify(idToken, ctx.jwks[provider], { issuer, audience }));
  } catch {
    throw new HttpError(401, 'invalid_token');
  }
  if (nonce !== undefined) {
    // Apple puts the SHA-256 of the raw nonce in the token; Google echoes the nonce as given.
    const hashed = createHash('sha256').update(nonce).digest('hex');
    if (payload.nonce !== nonce && payload.nonce !== hashed) throw new HttpError(401, 'invalid_nonce');
  }
  if (typeof payload.sub !== 'string' || !payload.sub) throw new HttpError(401, 'invalid_token');
  const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : null;
  const verified = payload.email_verified === true || payload.email_verified === 'true';
  return { sub: payload.sub, email, emailVerified: verified };
}
