import React, { useState } from 'react';
import { Switch, View } from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { Banner, Button, Card, Field, Screen, Segmented, T } from '@/components/ui';
import { useDataStore, useSettings } from '@/state/dataStore';
import { useSyncUi, syncNow } from '@/sync/syncEngine';
import { deleteAccount, clearDevice, downloadAccountExport, signOut } from '@/sync/account';
import { bodyweightCsv, fullJsonExport, workoutsCsv } from '@/core/csv';
import { exportTextFile } from '@/lib/exportFile';
import { confirm, notify } from '@/lib/dialogs';
import { fmt, formatRelative, s } from '@/i18n';
import type { WeightUnit } from '@/core/types';
import { useTheme } from '@/theme';

export default function SettingsScreen() {
  const router = useRouter();
  const t = useTheme();
  const settings = useSettings();
  const updateSettings = useDataStore((st) => st.updateSettings);
  const syncInfo = useDataStore((st) => st.sync);
  const pending = useDataStore((st) => Object.keys(st.dirty).length);
  const ui = useSyncUi();
  const [busy, setBusy] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const statusText =
    ui.status === 'syncing'
      ? s.settings.syncStatus.syncing
      : ui.status === 'offline'
        ? s.settings.syncStatus.offline
        : ui.status === 'error'
          ? fmt(s.settings.syncStatus.error, { msg: ui.error ?? '' })
          : syncInfo.lastSyncAt
            ? fmt(s.settings.syncStatus.idle, { when: formatRelative(syncInfo.lastSyncAt) })
            : s.settings.syncStatus.never;

  const onSignOut = async () => {
    await syncNow();
    const left = Object.keys(useDataStore.getState().dirty).length;
    const msg = left > 0 && useSyncUi.getState().status !== 'idle' ? fmt(s.settings.signOutUnsynced, { n: left }) : s.settings.signOutMsg;
    if (await confirm(s.settings.signOutTitle, msg, s.settings.signOut)) await run('signout', signOut);
  };

  const exportData = (kind: 'workouts' | 'bodyweight' | 'all') =>
    run(kind, async () => {
      const data = useDataStore.getState().data;
      const stamp = new Date().toISOString().slice(0, 10);
      if (kind === 'workouts') await exportTextFile(`gymlog-workouts-${stamp}.csv`, workoutsCsv(data, settings.unit), 'text/csv');
      else if (kind === 'bodyweight') await exportTextFile(`gymlog-bodyweight-${stamp}.csv`, bodyweightCsv(data, settings.unit), 'text/csv');
      else await exportTextFile(`gymlog-export-${stamp}.json`, fullJsonExport(data, Date.now()), 'application/json');
    });

  return (
    <Screen>
      <Card>
        <T kind="heading">{s.settings.units}</T>
        <Segmented<WeightUnit>
          label={s.settings.units}
          value={settings.unit}
          onChange={(unit) => updateSettings({ unit })}
          options={[
            { value: 'kg', label: 'kg' },
            { value: 'lb', label: 'lb' },
          ]}
        />
      </Card>

      <Card>
        <T kind="heading">{s.settings.restTimer}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <T style={{ flex: 1 }}>{s.settings.restTimerOn}</T>
          <Switch
            value={settings.restTimerEnabled}
            onValueChange={(v) => updateSettings({ restTimerEnabled: v })}
            accessibilityLabel={s.settings.restTimerOn}
            trackColor={{ true: t.primary, false: t.border }}
          />
        </View>
        {settings.restTimerEnabled ? (
          <Segmented<string>
            label={s.settings.restSeconds}
            value={String(settings.restTimerSeconds)}
            onChange={(v) => updateSettings({ restTimerSeconds: Number(v) })}
            options={['60', '90', '120', '180'].map((v) => ({ value: v, label: `${v}s` }))}
          />
        ) : null}
      </Card>

      <Card>
        <T kind="heading">{s.settings.account}</T>
        {ui.signedIn ? (
          <>
            <T>{fmt(s.settings.signedInAs, { email: syncInfo.accountEmail ?? '' })}</T>
            <T kind="muted" accessibilityLiveRegion="polite">
              {statusText}
            </T>
            {pending > 0 ? <T kind="small">{fmt(s.settings.pending, { n: pending })}</T> : null}
            <Button title={s.settings.syncNow} icon="sync" variant="secondary" loading={ui.status === 'syncing'} onPress={() => void syncNow()} />
            <Button title={s.settings.changePassword} icon="key-outline" variant="secondary" onPress={() => router.push('/account/change-password')} />
            <Button title={s.settings.signOut} icon="log-out-outline" variant="secondary" loading={busy === 'signout'} onPress={onSignOut} />
          </>
        ) : (
          <>
            <T kind="muted">{s.settings.guest}</T>
            <T>{s.settings.guestCta}</T>
            {ui.status === 'error' && ui.error ? <Banner tone="warning" text={fmt(s.settings.syncStatus.error, { msg: ui.error })} /> : null}
            <Button title={s.settings.signUp} icon="person-add-outline" onPress={() => router.push('/account/sign-up')} />
            <Button title={s.settings.signIn} icon="log-in-outline" variant="secondary" onPress={() => router.push('/account/sign-in')} />
          </>
        )}
      </Card>

      <Card>
        <T kind="heading">{s.settings.data}</T>
        <Button title={s.settings.exportWorkouts} icon="download-outline" variant="secondary" loading={busy === 'workouts'} onPress={() => exportData('workouts')} />
        <Button title={s.settings.exportBodyweight} icon="download-outline" variant="secondary" loading={busy === 'bodyweight'} onPress={() => exportData('bodyweight')} />
        <Button title={s.settings.exportAll} icon="download-outline" variant="secondary" loading={busy === 'all'} onPress={() => exportData('all')} />
        {ui.signedIn ? (
          <Button
            title={s.settings.exportAccount}
            icon="cloud-download-outline"
            variant="secondary"
            loading={busy === 'account'}
            onPress={() => run('account', async () => exportTextFile('gymlog-account-export.json', await downloadAccountExport(), 'application/json'))}
          />
        ) : null}
        <Button title={s.settings.privacy} icon="shield-checkmark-outline" variant="ghost" onPress={() => router.push('/privacy')} />
        {ui.signedIn ? (
          deleting ? (
            <View style={{ gap: 8 }}>
              <Banner tone="warning" text={s.settings.deleteAccountMsg} />
              <Field label={s.settings.deleteAccountPassword} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
              <Button
                title={s.settings.deleteAccount}
                variant="danger"
                loading={busy === 'delete'}
                onPress={async () => {
                  if (!(await confirm(s.settings.deleteAccountTitle, s.settings.deleteAccountMsg, s.common.delete))) return;
                  await run('delete', async () => {
                    await deleteAccount(password);
                    setDeleting(false);
                    setPassword('');
                    notify(s.settings.accountDeleted);
                  });
                }}
              />
              <Button title={s.common.cancel} variant="ghost" onPress={() => setDeleting(false)} />
            </View>
          ) : (
            <Button title={s.settings.deleteAccount} icon="trash-outline" variant="danger" onPress={() => setDeleting(true)} />
          )
        ) : (
          <Button
            title={s.settings.deleteLocal}
            icon="trash-outline"
            variant="danger"
            onPress={async () => {
              if (await confirm(s.settings.deleteLocalTitle, s.settings.deleteLocalMsg, s.common.delete)) await clearDevice();
            }}
          />
        )}
        {error ? <Banner tone="warning" text={error} /> : null}
      </Card>

      <T kind="small" style={{ textAlign: 'center' }}>
        {s.appName} · {fmt(s.settings.version, { v: Constants.expoConfig?.version ?? '1.0.0' })}
      </T>
    </Screen>
  );
}
