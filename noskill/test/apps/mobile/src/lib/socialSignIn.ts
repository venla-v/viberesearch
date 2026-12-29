import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { appConfig } from './config';

export interface SocialCredential {
  provider: 'apple' | 'google';
  idToken: string;
  nonce?: string;
}

export async function appleAvailable(): Promise<boolean> {
  return Platform.OS === 'ios' && (await AppleAuthentication.isAvailableAsync().catch(() => false));
}

/** NFR-20: Sign in with Apple. Returns null if the user cancelled. */
export async function signInWithApple(): Promise<SocialCredential | null> {
  const nonce = Crypto.randomUUID();
  try {
    const cred = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce,
    });
    if (!cred.identityToken) throw new Error('No identity token');
    return { provider: 'apple', idToken: cred.identityToken, nonce };
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return null;
    throw e;
  }
}

export function googleAvailable(): boolean {
  return Boolean(appConfig.googleWebClientId) && loadGoogle() !== null;
}

type GoogleModule = typeof import('@react-native-google-signin/google-signin');
let google: GoogleModule | null | undefined;

/** The Google module has native code; it's absent in Expo Go, so load it lazily. */
function loadGoogle(): GoogleModule | null {
  if (google !== undefined) return google;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    google = require('@react-native-google-signin/google-signin') as GoogleModule;
    google.GoogleSignin.configure({ webClientId: appConfig.googleWebClientId, iosClientId: appConfig.googleIosClientId || undefined });
  } catch {
    google = null;
  }
  return google;
}

/** NFR-20: Sign in with Google. Returns null if the user cancelled. */
export async function signInWithGoogle(): Promise<SocialCredential | null> {
  const g = loadGoogle();
  if (!g) throw new Error('Google sign-in is not available in this build');
  await g.GoogleSignin.hasPlayServices();
  const res = await g.GoogleSignin.signIn();
  if (res.type !== 'success') return null;
  if (!res.data.idToken) throw new Error('No ID token');
  // We sign the user in to our own backend; the Google session isn't needed afterwards.
  await g.GoogleSignin.signOut().catch(() => undefined);
  return { provider: 'google', idToken: res.data.idToken };
}
