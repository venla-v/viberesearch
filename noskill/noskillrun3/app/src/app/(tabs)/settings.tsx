import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { useDialog } from '../../components/Dialog';
import { Banner, Button, Card, Field, Screen, Segmented, T, Toggle } from '../../components/ui';
import { bodyweightToCsv, toJsonExport, workoutsToCsv } from '../../core/exportData';
import type { ThemePreference, WeightUnit } from '../../core/types';
import { API_URL, errorCode } from '../../api/client';
import { formatDateTime, t } from '../../i18n';
import { shareTextFile } from '../../platform/share';
import { deleteAccount, deleteLocalData, hasUnsyncedChanges, signOut, updateSettings } from '../../store/actions';
import { getState, update, useAppState } from '../../store/store';
import { generateDemoData } from '../../core/demoData';
import { syncNow, useSyncStatus } from '../../store/sync';

export default function Settings() {
  const settings = useAppState((d) => d.settings);
  const account = useAppState((d) => d.account);
  const sync = useAppState((d) => d.sync);
  const status = useSyncStatus();
  const dialog = useDialog();
  const [restText, setRestText] = useState(String(settings.restTimerSeconds));
  const [busy, setBusy] = useState(false);
  const pending = Object.keys(sync.pending).length;
  const signedIn = !!account?.token;

  async function doExport(kind: 'csv' | 'bwcsv' | 'json') {
    const d = getState();
    const stamp = new Date().toISOString().slice(0, 10);
    try {
      if (kind === 'csv') await shareTextFile(`workouts-${stamp}.csv`, workoutsToCsv(d, d.settings.unit), 'text/csv');
      if (kind === 'bwcsv')
        await shareTextFile(`bodyweight-${stamp}.csv`, bodyweightToCsv(d, d.settings.unit), 'text/csv');
      if (kind === 'json')
        await shareTextFile(`liftlog-export-${stamp}.json`, toJsonExport(d, Date.now()), 'application/json');
    } catch (e) {
      await dialog.alert({ title: t('settings.exportFailed', { error: e instanceof Error ? e.message : String(e) }) });
    }
  }

  async function handleSignOut() {
    if (hasUnsyncedChanges()) {
      await syncNow();
    }
    const unsynced = hasUnsyncedChanges();
    const ok = await dialog.confirm({
      title: t('settings.signOutTitle'),
      message: unsynced ? t('settings.signOutUnsynced') : t('settings.signOutMessage'),
      confirmLabel: unsynced ? t('settings.signOutAnyway') : t('settings.signOut'),
      destructive: unsynced,
    });
    if (ok) await signOut();
  }

  async function handleDeleteAccount() {
    const ok = await dialog.confirm({
      title: t('settings.deleteAccountTitle'),
      message: t('settings.deleteAccountMessage'),
      confirmLabel: t('settings.deleteAccountConfirm'),
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await deleteAccount();
    } catch (e) {
      const code = errorCode(e);
      await dialog.alert({
        title: t('settings.deleteAccount'),
        message: code === 'network' ? t('settings.deleteAccountOffline') : t('auth.errors.unknown'),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteLocal() {
    const ok = await dialog.confirm({
      title: t('settings.deleteLocalTitle'),
      message: t('settings.deleteLocalMessage'),
      confirmLabel: t('common.delete'),
      destructive: true,
    });
    if (ok) await deleteLocalData();
  }

  const syncLine =
    status === 'syncing'
      ? t('settings.syncing')
      : status === 'offline'
        ? t('settings.syncOffline')
        : sync.lastSyncAt
          ? t('settings.lastSync', { time: formatDateTime(sync.lastSyncAt) })
          : t('settings.neverSynced');

  return (
    <Screen>
      <Card>
        <T variant="heading">{t('settings.units')}</T>
        <Segmented<WeightUnit>
          label={t('settings.units')}
          value={settings.unit}
          onChange={(unit) => updateSettings({ unit })}
          options={[
            { value: 'kg', label: 'kg' },
            { value: 'lb', label: 'lb' },
          ]}
        />
      </Card>

      <Card>
        <T variant="heading">{t('settings.theme')}</T>
        <Segmented<ThemePreference>
          label={t('settings.theme')}
          value={settings.theme}
          onChange={(theme) => updateSettings({ theme })}
          options={[
            { value: 'system', label: t('settings.themeSystem') },
            { value: 'light', label: t('settings.themeLight') },
            { value: 'dark', label: t('settings.themeDark') },
          ]}
        />
      </Card>

      <Card>
        <T variant="heading">{t('settings.restTimer')}</T>
        <Toggle
          label={t('settings.restTimerOn')}
          value={settings.restTimerEnabled}
          onChange={(v) => updateSettings({ restTimerEnabled: v })}
        />
        {settings.restTimerEnabled ? (
          <Field
            label={t('settings.restSeconds')}
            value={restText}
            keyboardType="number-pad"
            inputMode="numeric"
            onChangeText={(s) => {
              setRestText(s);
              const n = Number(s);
              if (Number.isInteger(n) && n >= 10 && n <= 900) updateSettings({ restTimerSeconds: n });
            }}
          />
        ) : null}
      </Card>

      <Card>
        <T variant="heading">{t('settings.account')}</T>
        {account ? (
          <>
            <T>{t('settings.signedInAs', { email: account.email })}</T>
            {!signedIn ? (
              <Banner tone="warning" text={t('settings.sessionExpired')} />
            ) : (
              <T variant="small">{syncLine}</T>
            )}
            {pending > 0 ? <T variant="small">{t('settings.pendingChanges', { count: pending })}</T> : null}
            {signedIn ? (
              <Button
                label={t('settings.syncNow')}
                variant="secondary"
                loading={status === 'syncing'}
                onPress={() => void syncNow()}
              />
            ) : (
              <Button label={t('settings.signIn')} onPress={() => router.push('/account/sign-in')} />
            )}
            <Button label={t('settings.signOut')} variant="secondary" onPress={handleSignOut} />
          </>
        ) : (
          <>
            <T variant="muted">{t('settings.notSignedIn')}</T>
            <Button
              label={t('settings.createAccount')}
              onPress={() => router.push('/account/register')}
              testID="create-account"
            />
            <Button
              label={t('settings.signIn')}
              variant="secondary"
              onPress={() => router.push('/account/sign-in')}
              testID="sign-in"
            />
          </>
        )}
      </Card>

      <Card>
        <T variant="heading">{t('settings.data')}</T>
        <Button label={t('settings.exportCsv')} variant="secondary" onPress={() => doExport('csv')} />
        <Button label={t('settings.exportBodyweightCsv')} variant="secondary" onPress={() => doExport('bwcsv')} />
        <Button label={t('settings.exportJson')} variant="secondary" onPress={() => doExport('json')} />
        <Button label={t('settings.privacy')} variant="ghost" onPress={() => router.push('/privacy')} />
        {signedIn ? (
          <Button
            label={t('settings.deleteAccount')}
            variant="danger"
            loading={busy}
            onPress={handleDeleteAccount}
            testID="delete-account"
          />
        ) : (
          <Button label={t('settings.deleteLocal')} variant="danger" onPress={handleDeleteLocal} />
        )}
      </Card>

      {__DEV__ ? (
        <Card>
          <T variant="heading">Developer</T>
          <T variant="small">
            Development builds only. Adds 12 weeks of sample workouts, two templates and bodyweight entries.
          </T>
          <Button
            label="Load demo data"
            variant="secondary"
            testID="load-demo"
            onPress={() => update((d) => generateDemoData(d, Date.now()))}
          />
        </Card>
      ) : null}

      <Card>
        <T variant="heading">{t('settings.about')}</T>
        <T variant="small">{t('settings.version', { version: Constants.expoConfig?.version ?? '1.0.0' })}</T>
        <T variant="small">{t('settings.serverUrl', { url: API_URL })}</T>
      </Card>
    </Screen>
  );
}
