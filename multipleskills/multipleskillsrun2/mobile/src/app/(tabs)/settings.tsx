import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { shareFile } from '@/components/share';
import { Button, Card, confirm, ListItem, Notice, notify, Row, Screen, Segmented, Text } from '@/components/ui';
import { api } from '@/api/client';
import { bodyweightToCsv, workoutsToCsv } from '@/core/csv';
import { pendingChanges } from '@/core/data';
import { toDateKey } from '@/core/stats';
import { formatDate, formatTime, t, tn } from '@/i18n';
import { exerciseById, useApp } from '@/store/store';
import { space, useTheme } from '@/theme';

/** Demo helper: on in development, or when EXPO_PUBLIC_ENABLE_SAMPLE_DATA=true at build time. */
const SAMPLE_DATA = __DEV__ || process.env.EXPO_PUBLIC_ENABLE_SAMPLE_DATA === 'true';
const REST_OPTIONS = ['60', '90', '120', '180'] as const;

export default function SettingsScreen() {
  const { c } = useTheme();
  const data = useApp((s) => s.data);
  const account = useApp((s) => s.account);
  const sync = useApp((s) => s.sync);
  const active = useApp((s) => s.activeWorkout);
  const update = useApp((s) => s.updateSettings);
  const syncNow = useApp((s) => s.syncNow);
  const signOut = useApp((s) => s.signOut);
  const forgetLocalData = useApp((s) => s.forgetLocalData);
  const settings = data.settings.settings;
  const pending = pendingChanges(data).length;
  const [busy, setBusy] = useState(false);

  async function exportCsv() {
    const day = toDateKey(Date.now());
    await shareFile(`gymlog-workouts-${day}.csv`, workoutsToCsv(Object.values(data.workouts), (id) => exerciseById(data, id)), 'text/csv');
    await shareFile(`gymlog-bodyweight-${day}.csv`, bodyweightToCsv(Object.values(data.bodyweights)), 'text/csv');
  }

  async function exportJson() {
    if (!account) return;
    try {
      const json = await api.exportData(account.token);
      await shareFile(`gymlog-account-${toDateKey(Date.now())}.json`, JSON.stringify(json, null, 2), 'application/json');
    } catch (e) {
      notify(e instanceof Error && e.message !== 'offline' ? e.message : t('auth.offline'));
    }
  }

  async function doSignOut() {
    if (active) return notify(t('settings.signOutActive'));
    if (!(await confirm(t('settings.signOutTitle'), t('settings.signOutBody'), t('settings.signOut')))) return;
    setBusy(true);
    const { unsynced } = await signOut();
    setBusy(false);
    if (unsynced > 0 && !(await confirm(t('settings.signOutTitle'), t('settings.signOutUnsynced', { n: unsynced }), t('settings.signOut')))) return;
    await forgetLocalData();
  }

  async function deleteLocal() {
    if (await confirm(t('settings.deleteLocalTitle'), t('settings.deleteLocalBody'))) await forgetLocalData();
  }

  const syncText =
    sync.status === 'syncing' ? t('settings.syncing')
      : sync.status === 'offline' ? t('settings.syncOffline')
        : sync.status === 'error' && sync.error !== 'session-expired' ? t('settings.syncError', { error: sync.error ?? '' })
          : sync.lastSyncAt ? t('settings.syncIdle', { time: `${formatDate(sync.lastSyncAt, { day: 'numeric', month: 'short' })} ${formatTime(sync.lastSyncAt)}` })
            : t('settings.syncNever');

  return (
    <Screen>
      <Card>
        <Text variant="heading">{t('settings.units')}</Text>
        <Segmented label={t('settings.units')} value={settings.unit} onChange={(unit) => update({ unit })} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} />
        <Text variant="heading">{t('settings.theme')}</Text>
        <Segmented
          label={t('settings.theme')}
          value={settings.theme}
          onChange={(theme) => update({ theme })}
          options={(['system', 'light', 'dark'] as const).map((v) => ({ value: v, label: t(`settings.theme.${v}`) }))}
        />
      </Card>

      <Card>
        <Text variant="heading">{t('settings.restTimer')}</Text>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={{ flex: 1 }}>{t('settings.restTimerOn')}</Text>
          <Switch
            accessibilityLabel={t('settings.restTimerOn')}
            value={settings.restTimerEnabled}
            onValueChange={(restTimerEnabled) => update({ restTimerEnabled })}
            trackColor={{ true: c.accent, false: c.border }}
            testID="rest-toggle"
          />
        </Row>
        {settings.restTimerEnabled ? (
          <Segmented
            label={t('settings.restSeconds')}
            value={String(settings.restTimerSeconds) as (typeof REST_OPTIONS)[number]}
            onChange={(v) => update({ restTimerSeconds: Number(v) })}
            options={REST_OPTIONS.map((v) => ({ value: v, label: `${Number(v) / 60 >= 1 && Number(v) % 60 === 0 ? `${Number(v) / 60} min` : `${v} s`}` }))}
          />
        ) : null}
      </Card>

      <Card testID="account-card">
        <Text variant="heading">{t('settings.account')}</Text>
        {!account ? (
          <>
            <Text variant="muted">{t('settings.noAccount')}</Text>
            <Row>
              <Button kind="primary" title={t('settings.signIn')} onPress={() => router.push('/account/sign-in')} style={{ flex: 1 }} testID="go-sign-in" />
              <Button title={t('settings.createAccount')} onPress={() => router.push('/account/sign-up')} style={{ flex: 1 }} testID="go-sign-up" />
            </Row>
          </>
        ) : (
          <>
            <Text variant="label" testID="signed-in-as">{t('settings.signedInAs', { email: account.user.email })}</Text>
            {account.expired ? (
              <>
                <Notice tone="warning">{t('settings.sessionExpired')}</Notice>
                <Button kind="primary" title={t('settings.signIn')} onPress={() => router.push({ pathname: '/account/sign-in', params: { email: account.user.email } })} />
              </>
            ) : (
              <>
                <Text variant="muted" testID="sync-status">{syncText}</Text>
                {pending ? <Text variant="small">{tn(pending, 'settings.pending', 'settings.pending')}</Text> : null}
                <Button icon="cloud" title={t('settings.syncNow')} onPress={syncNow} loading={sync.status === 'syncing'} testID="sync-now" />
              </>
            )}
            {account.user.hasPassword && !account.expired ? <ListItem title={t('settings.changePassword')} onPress={() => router.push('/account/change-password')} /> : null}
            <Button title={t('settings.signOut')} onPress={doSignOut} loading={busy} testID="sign-out" />
            {!account.expired ? <Button kind="danger" title={t('settings.deleteAccount')} onPress={() => router.push('/account/delete')} testID="go-delete-account" /> : null}
          </>
        )}
      </Card>

      <Card>
        <Text variant="heading">{t('settings.data')}</Text>
        <Button icon="download" title={t('settings.exportCsv')} onPress={exportCsv} testID="export-csv" />
        {account && !account.expired ? <Button icon="download" title={t('settings.exportJson')} onPress={exportJson} testID="export-json" /> : null}
        {!account ? <Button kind="danger" icon="trash" title={t('settings.deleteLocal')} onPress={deleteLocal} testID="delete-local" /> : null}
        {SAMPLE_DATA ? (
          <Button title="Load sample history (demo)" onPress={useApp.getState().loadSampleData} testID="load-sample" />
        ) : null}
        <ListItem title={t('settings.privacy')} onPress={() => router.push('/privacy')} testID="go-privacy" />
      </Card>

      <View style={{ alignItems: 'center', gap: space.xs }}>
        <Text variant="small">{t('app.name')} · {t('settings.version', { v: Constants.expoConfig?.version ?? '1.0.0' })}</Text>
      </View>
    </Screen>
  );
}
