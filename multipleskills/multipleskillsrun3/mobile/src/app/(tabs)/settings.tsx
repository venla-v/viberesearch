import { router } from 'expo-router';
import { Platform, Share } from 'react-native';

import { formatDate, formatTime, t } from '@/i18n';
import { exportCsv } from '@/lib/csv';
import { deleteAccount, signOut, syncNow, wipeLocalData } from '@/store/account';
import { exerciseById, getState, live, setUnit, useStore } from '@/store/store';
import { Button, Card, Chips, Screen, T } from '@/ui/components';
import { confirm, notify } from '@/ui/confirm';
import { useColors } from '@/ui/theme';

async function exportData() {
  const s = getState();
  const csv = exportCsv(live(s.workouts), live(s.bodyweights), (id) => exerciseById(id, s), s.settings.unit);
  if (Platform.OS === 'web') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `gym-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  } else {
    await Share.share({ message: csv, title: 'gym-export.csv' });
  }
}

export default function Settings() {
  const unit = useStore((s) => s.settings.unit);
  const sync = useStore((s) => s.sync);
  const c = useColors();

  return (
    <Screen>
      <Card>
        <T v="h2">{t('settings.units')}</T>
        <Chips label={t('settings.units')} value={unit} onChange={setUnit} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} />
      </Card>

      <Card>
        <T v="h2">{t('settings.account')}</T>
        {sync.error ? <T style={{ color: c.danger }} accessibilityLiveRegion="polite">{sync.error}</T> : null}
        {sync.token ? (
          <>
            <T>{t('settings.signedInAs', { email: sync.email ?? '' })}</T>
            <T v="muted">{sync.lastSyncAt ? t('settings.lastSync', { time: `${formatDate(sync.lastSyncAt)} ${formatTime(sync.lastSyncAt)}` }) : t('settings.neverSynced')}</T>
            {sync.dirty.length > 0 && <T v="muted">{t('settings.pending', { count: sync.dirty.length })}</T>}
            <Button icon="sync-outline" label={t('settings.syncNow')} onPress={syncNow} />
            <Button icon="log-out-outline" label={t('settings.signOut')} onPress={signOut} />
            <T v="small">{t('settings.signOutNote')}</T>
            <Button v="danger" icon="trash-outline" label={t('settings.deleteAccount')} onPress={async () => {
              if (!(await confirm(t('settings.deleteAccountConfirm')))) return;
              try { await deleteAccount(); } catch (e) { notify((e as Error).message); }
            }} />
          </>
        ) : (
          <>
            <T v="muted">{t('settings.noAccount')}</T>
            <Button v="primary" icon="person-circle-outline" label={t('settings.signIn')} onPress={() => router.push('/auth')} testID="sign-in" />
          </>
        )}
      </Card>

      <Card>
        <T v="h2">{t('settings.data')}</T>
        <Button icon="download-outline" label={t('settings.export')} onPress={exportData} />
        {!sync.token && (
          <Button v="danger" icon="trash-outline" label={t('settings.wipe')}
            onPress={async () => { if (await confirm(t('settings.wipeConfirm'))) wipeLocalData(); }} />
        )}
        <Button v="ghost" label={t('settings.privacy')} onPress={() => router.push('/privacy')} />
      </Card>
    </Screen>
  );
}
