import Constants from 'expo-constants';
import { router } from 'expo-router';
import React from 'react';
import { confirmDestructive, showDialog, showToast } from '../../components/Dialog';
import { Button, Card, ErrorText, H2, Notice, P, Screen, Segmented } from '../../components/ui';
import { bodyweightToCsv, workoutsToCsv } from '../../core/csv';
import { toLocalDateString } from '../../core/stats';
import { api } from '../../lib/api';
import { saveTextFile } from '../../lib/exportFile';
import { formatDateTime, t } from '../../i18n';
import { allExercises, clearLocalData, updateSettings, useStore } from '../../state/store';
import { signOut, syncNow } from '../../state/sync';

export default function Settings() {
  const settings = useStore((s) => s.settings);
  const auth = useStore((s) => s.auth);
  const sync = useStore((s) => s.sync);

  const exportCsv = async () => {
    const s = useStore.getState();
    const date = toLocalDateString(Date.now());
    await saveTextFile(`workouts-${date}.csv`, workoutsToCsv(s.sessions, allExercises(s.customExercises).all, s.settings.unit), 'text/csv');
    await saveTextFile(`bodyweight-${date}.csv`, bodyweightToCsv(s.bodyweight, s.settings.unit), 'text/csv');
    showToast(t('settings.exported'));
  };

  const exportAccount = async () => {
    try {
      const data = await api('GET', '/account/export', undefined, auth.token);
      await saveTextFile('workout-account-export.json', JSON.stringify(data, null, 2), 'application/json');
      showToast(t('settings.exported'));
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e));
    }
  };

  const doSignOut = async () => {
    const r = await showDialog(t('settings.signOutTitle'), t('settings.signOutMessage'), [
      { label: t('settings.signOutKeep'), value: 'keep', variant: 'primary' },
      { label: t('settings.signOutRemove'), value: 'remove', variant: 'danger' },
      { label: t('common.cancel'), value: 'cancel', variant: 'secondary' },
    ]);
    if (r === 'keep' || r === 'remove') await signOut(r === 'remove');
  };

  return (
    <Screen>
      <Card>
        <H2>{t('settings.units')}</H2>
        <Segmented
          label={t('settings.units')}
          value={settings.unit}
          onChange={(unit) => updateSettings({ unit })}
          options={[
            { value: 'kg', label: 'kg' },
            { value: 'lb', label: 'lb' },
          ]}
        />
        <H2>{t('settings.restTimer')}</H2>
        <Segmented
          label={t('settings.restTimer')}
          value={settings.restTimerSeconds}
          onChange={(restTimerSeconds) => updateSettings({ restTimerSeconds })}
          options={[
            { value: 0, label: t('settings.restOff') },
            { value: 60, label: '1:00' },
            { value: 90, label: '1:30' },
            { value: 120, label: '2:00' },
            { value: 180, label: '3:00' },
          ]}
        />
      </Card>

      <Card>
        <H2>{t('settings.account')}</H2>
        {auth.sessionExpired && <ErrorText>{t('settings.sessionExpired')}</ErrorText>}
        {!auth.token ? (
          <>
            <P muted style={{ marginBottom: 8 }}>
              {t('settings.accountInfo')}
            </P>
            <Button icon="person-circle-outline" label={t('settings.signInOrCreate')} onPress={() => router.push('/account')} testID="open-account" />
          </>
        ) : (
          <>
            <P style={{ fontWeight: '700' }}>{t('settings.signedInAs', { email: auth.email ?? '' })}</P>
            <P muted>{auth.lastSyncAt ? t('settings.lastSync', { time: formatDateTime(auth.lastSyncAt) }) : t('settings.neverSynced')}</P>
            {sync.status === 'syncing' && <Notice icon="sync-outline">{t('settings.syncing')}</Notice>}
            {sync.status === 'offline' && <Notice icon="cloud-offline-outline">{t('settings.offline')}</Notice>}
            {sync.status === 'error' && <ErrorText>{t('settings.syncError', { error: sync.error ?? '' })}</ErrorText>}
            {auth.conflicts > 0 && <Notice icon="git-merge-outline">{t('settings.conflicts', { count: auth.conflicts })}</Notice>}
            <Button variant="secondary" icon="sync" label={t('settings.syncNow')} onPress={() => void syncNow()} loading={sync.status === 'syncing'} testID="sync-now" />
            {auth.provider === 'password' && <Button variant="secondary" icon="key-outline" label={t('settings.changePassword')} onPress={() => router.push('/change-password')} />}
            <Button variant="secondary" icon="log-out-outline" label={t('settings.signOut')} onPress={doSignOut} testID="sign-out" />
            <Button variant="ghost" icon="trash-outline" label={t('settings.deleteAccount')} onPress={() => router.push('/delete-account')} />
          </>
        )}
      </Card>

      <Card>
        <H2>{t('settings.data')}</H2>
        <Button variant="secondary" icon="download-outline" label={t('settings.exportCsv')} onPress={exportCsv} />
        {auth.token && <Button variant="secondary" icon="cloud-download-outline" label={t('settings.exportAccount')} onPress={exportAccount} />}
        <Button
          variant="ghost"
          icon="trash-outline"
          label={t('settings.deleteLocal')}
          onPress={async () => {
            if (await confirmDestructive(t('settings.deleteLocalTitle'), t('settings.deleteLocalMessage'), t('common.delete'))) {
              if (auth.token) await signOut(true);
              else clearLocalData();
            }
          }}
        />
      </Card>

      <Card>
        <H2>{t('settings.about')}</H2>
        <Button variant="ghost" icon="shield-checkmark-outline" label={t('settings.privacy')} onPress={() => router.push('/privacy')} />
        <P muted>{t('settings.version', { version: Constants.expoConfig?.version ?? '1.0.0' })}</P>
      </Card>
    </Screen>
  );
}
