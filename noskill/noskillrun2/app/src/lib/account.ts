import { confirm, notify } from '../components/Dialog';
import { bodyweightToCsv, sessionsToCsv } from '../core/csv';
import { findExercise } from '../core/exercises';
import { t } from '../i18n';
import { dataSnapshot, useData } from '../store/data';
import { useWorkout } from '../store/workout';
import { api, ApiError } from './api';
import { saveTextFile } from './files';
import { syncNow, useSyncStatus } from './sync';

export function errorMessage(e: unknown): string {
  const code = e instanceof ApiError ? e.code : 'unknown';
  const msg = t(`account.errors.${code}`);
  return msg.startsWith('account.errors.') ? t('account.errors.unknown') : msg;
}

export async function signedIn(res: { token: string; user: { id: string; email: string; provider: string } }) {
  // Data created on this device without an account is uploaded to the new account.
  useData.getState().setAuth({ token: res.token, user: res.user }, { uploadLocalData: true });
  await syncNow();
}

export async function signOut(): Promise<boolean> {
  const status = await syncNow();
  const pending = Object.keys(useData.getState().syncMeta.dirty).length;
  const message = pending > 0 || status !== 'ok' ? `${t('settings.signOutUnsynced')}\n\n${t('settings.signOutConfirm')}` : t('settings.signOutConfirm');
  if (!(await confirm(t('settings.signOutConfirmTitle'), message, t('settings.signOut')))) return false;
  const auth = useData.getState().auth;
  if (auth) await api.logout(auth.token).catch(() => undefined);
  useData.getState().wipeAll();
  useWorkout.getState().clear();
  useSyncStatus.setState({ status: 'idle', lastSyncedAt: null, conflicts: 0 });
  return true;
}

export async function deleteAccount(): Promise<boolean> {
  const auth = useData.getState().auth;
  if (!auth) return false;
  if (!(await confirm(t('settings.deleteAccountConfirmTitle'), t('settings.deleteAccountConfirm'), t('settings.deleteAccount')))) return false;
  try {
    await api.deleteAccount(auth.token);
  } catch (e) {
    await notify(t('settings.deleteAccount'), e instanceof ApiError && e.status === 0 ? t('settings.deleteAccountOffline') : errorMessage(e));
    return false;
  }
  useData.getState().wipeAll();
  useWorkout.getState().clear();
  useSyncStatus.setState({ status: 'idle', lastSyncedAt: null, conflicts: 0 });
  await notify(t('settings.deleteAccountDone'));
  return true;
}

export async function deleteLocalData(): Promise<void> {
  if (!(await confirm(t('settings.deleteLocalConfirmTitle'), t('settings.deleteLocalConfirm'), t('common.delete')))) return;
  useData.getState().wipeAll();
  useWorkout.getState().clear();
  await notify(t('settings.deleted'));
}

const stampName = () => new Date().toISOString().slice(0, 10);

export async function exportWorkoutsCsv() {
  const s = dataSnapshot();
  const name = `workouts-${stampName()}.csv`;
  await saveTextFile(name, sessionsToCsv(s.sessions, (id) => findExercise(id, s.exercises)?.name ?? id, s.settings.unit), 'text/csv');
}

export async function exportBodyweightCsv() {
  const s = dataSnapshot();
  await saveTextFile(`bodyweight-${stampName()}.csv`, bodyweightToCsv(s.bodyweights, s.settings.unit), 'text/csv');
}

/** Full export of everything stored on the device (GDPR access/portability). */
export async function exportAllJson() {
  const s = dataSnapshot();
  const live = <T extends { deleted?: boolean }>(m: Record<string, T>) => Object.values(m).filter((x) => !x.deleted);
  const payload = {
    exportedAt: new Date().toISOString(),
    note: 'Weights are in kilograms.',
    account: useData.getState().auth?.user ?? null,
    settings: s.settings,
    customExercises: live(s.exercises),
    templates: live(s.templates),
    workouts: live(s.sessions),
    bodyweight: live(s.bodyweights),
  };
  await saveTextFile(`workout-data-${stampName()}.json`, JSON.stringify(payload, null, 2), 'application/json');
}
