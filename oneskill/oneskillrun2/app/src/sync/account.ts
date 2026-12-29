import { api, type AuthResponse, type PublicUser } from './api';
import { setToken } from './tokenStorage';
import { syncNow, useSyncUi } from './syncEngine';
import { useDataStore } from '@/state/dataStore';
import { useWorkoutStore } from '@/state/workoutStore';
import { clearRevs, markAllDirty } from '@/core/sync';

/** Account actions (FR-31, FR-32, FR-35). */

async function onSignedIn(res: AuthResponse): Promise<void> {
  await setToken(res.token);
  const st = useDataStore.getState();
  // Upload everything already on the device (guest data) and pull the account's data.
  st.replaceFromSync(clearRevs(st.data), markAllDirty(st.data), { cursor: 0, accountEmail: res.user.email, lastSyncAt: undefined });
  useSyncUi.setState({ signedIn: true });
  await syncNow();
}

export async function signUp(email: string, password: string) {
  await onSignedIn(await api<AuthResponse>('POST', '/auth/register', { email, password }, { auth: false }));
}

export async function signIn(email: string, password: string) {
  await onSignedIn(await api<AuthResponse>('POST', '/auth/login', { email, password }, { auth: false }));
}

export async function signInWithProvider(provider: 'google' | 'apple', idToken: string) {
  await onSignedIn(await api<AuthResponse>('POST', '/auth/oauth', { provider, idToken }, { auth: false }));
}

export async function getProviders() {
  return api<{ email: boolean; google: false | 'mock' | 'real'; apple: false | 'mock' | 'real' }>('GET', '/auth/providers', undefined, {
    auth: false,
    timeoutMs: 5000,
  });
}

export async function requestPasswordReset(email: string) {
  await api('POST', '/auth/forgot', { email }, { auth: false });
}

export async function resetPassword(email: string, code: string, password: string) {
  await onSignedIn(await api<AuthResponse>('POST', '/auth/reset', { email, code, password }, { auth: false }));
}

export async function changePassword(currentPassword: string, newPassword: string) {
  await api('POST', '/auth/change-password', { currentPassword, newPassword });
}

export async function me(): Promise<PublicUser> {
  return (await api<{ user: PublicUser }>('GET', '/me')).user;
}

/** Remove all local data and the token (after sign-out or account deletion). */
export async function clearDevice() {
  await setToken(null);
  useDataStore.getState().resetAll();
  useWorkoutStore.getState().discard();
  useSyncUi.setState({ signedIn: false, status: 'idle', error: undefined });
}

/** Signs out: tries a final sync, revokes the session on the server, clears this device. */
export async function signOut() {
  await syncNow().catch(() => {});
  await api('POST', '/auth/logout').catch(() => {});
  await clearDevice();
}

export async function deleteAccount(password: string) {
  await api('DELETE', '/account', { password });
  await clearDevice();
}

export async function downloadAccountExport(): Promise<string> {
  return JSON.stringify(await api('GET', '/account/export'), null, 2);
}

export function pendingChanges(): number {
  return Object.keys(useDataStore.getState().dirty).length;
}
