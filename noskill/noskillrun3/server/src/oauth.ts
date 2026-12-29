// Sign in with platform accounts (NFR-20).
//
// The app sends an identity token obtained from Apple or Google; the server
// verifies it and maps the provider's subject to a user. Real verification
// (checking the JWT signature against the provider's JWKS, issuer, audience
// and expiry) is not implemented in this build. For local development a mock
// verifier accepts tokens of the form "mock:<email>".

export type Provider = 'apple' | 'google';

export interface VerifiedIdentity {
  provider: Provider;
  subject: string;
  email: string;
}

export interface IdentityVerifier {
  verify(provider: Provider, idToken: string): Promise<VerifiedIdentity | null>;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class MockIdentityVerifier implements IdentityVerifier {
  async verify(provider: Provider, idToken: string): Promise<VerifiedIdentity | null> {
    if (!idToken.startsWith('mock:')) return null;
    const email = idToken.slice(5).trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return null;
    return { provider, subject: `mock-${provider}-${email}`, email };
  }
}

export class UnconfiguredIdentityVerifier implements IdentityVerifier {
  async verify(): Promise<VerifiedIdentity | null> {
    return null;
  }
}
