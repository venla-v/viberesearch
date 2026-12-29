import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { notify } from '../../components/Dialog';
import { Banner, Body, Button, Card, Field, H2, ListItem, Muted, Screen, Segmented } from '../../components/ui';
import type { ThemePref, Unit } from '../../core/types';
import { formatTime, t } from '../../i18n';
import { deleteAccount, deleteLocalData, errorMessage, exportAllJson, exportBodyweightCsv, exportWorkoutsCsv, signOut } from '../../lib/account';
import { api } from '../../lib/api';
import { syncNow, useSyncStatus } from '../../lib/sync';
import { useData } from '../../store/data';

function ChangePassword({ token }: { token: string }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!open) return <Button kind="secondary" icon="key-outline" title={t('settings.changePassword')} onPress={() => setOpen(true)} />;
  return (
    <>
      <Field label={t('settings.currentPassword')} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
      <Field label={t('settings.newPassword')} value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" placeholder={t('account.passwordHint')} />
      {error ? <Banner kind="error">{error}</Banner> : null}
      <Button
        title={t('settings.changePassword')}
        loading={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await api.changePassword(token, current, next);
            setOpen(false);
            setCurrent('');
            setNext('');
            setError(null);
            await notify(t('settings.passwordChanged'));
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      />
      <Button kind="ghost" title={t('common.cancel')} onPress={() => setOpen(false)} />
    </>
  );
}

function AccountSection() {
  const router = useRouter();
  const auth = useData((s) => s.auth);
  const pending = useData((s) => Object.keys(s.syncMeta.dirty).length);
  const { status, lastSyncedAt } = useSyncStatus();

  if (!auth) {
    return (
      <Card>
        <H2>{t('settings.account')}</H2>
        <Body>{t('settings.notSignedIn')}</Body>
        <Button icon="person-circle-outline" title={t('settings.signInCta')} onPress={() => router.push('/account')} testID="go-account" />
      </Card>
    );
  }
  const effective = auth.expired ? 'expired' : status;
  const statusText = effective === 'ok' && lastSyncedAt ? t('settings.syncStatus.ok', { time: formatTime(lastSyncedAt) }) : t(`settings.syncStatus.${effective === 'ok' ? 'idle' : effective}`);
  return (
    <Card>
      <H2>{t('settings.account')}</H2>
      <Body>{t('settings.signedInAs', { email: auth.user.email })}</Body>
      <Banner kind={effective === 'ok' ? 'success' : effective === 'offline' || effective === 'syncing' || effective === 'idle' ? 'info' : 'warning'}>{statusText}</Banner>
      {pending > 0 ? <Muted>{t('settings.pending', { count: pending })}</Muted> : null}
      {auth.expired ? (
        <Button icon="log-in-outline" title={t('account.signIn')} onPress={() => router.push('/account')} />
      ) : (
        <Button kind="secondary" icon="sync" title={t('settings.syncNow')} onPress={() => void syncNow()} loading={status === 'syncing'} testID="sync-now" />
      )}
      {auth.user.provider === 'password' && !auth.expired ? <ChangePassword token={auth.token} /> : null}
      <Button kind="secondary" icon="log-out-outline" title={t('settings.signOut')} onPress={() => void signOut()} />
      <Button kind="danger" icon="trash-outline" title={t('settings.deleteAccount')} onPress={() => void deleteAccount()} />
    </Card>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const settings = useData((s) => s.settings);
  const setSettings = useData((s) => s.setSettings);
  const signedIn = useData((s) => !!s.auth);

  return (
    <Screen>
      <Card>
        <H2>{t('settings.units')}</H2>
        <Segmented<Unit>
          label={t('settings.units')}
          value={settings.unit}
          onChange={(unit) => setSettings({ unit })}
          options={[
            { value: 'kg', label: 'kg' },
            { value: 'lb', label: 'lb' },
          ]}
        />
        <H2>{t('settings.theme')}</H2>
        <Segmented<ThemePref>
          label={t('settings.theme')}
          value={settings.theme}
          onChange={(theme) => setSettings({ theme })}
          options={[
            { value: 'system', label: t('settings.themeSystem') },
            { value: 'light', label: t('settings.themeLight') },
            { value: 'dark', label: t('settings.themeDark') },
          ]}
        />
        <H2>{t('settings.restTimer')}</H2>
        <Segmented<string>
          label={t('settings.restTimer')}
          value={String(settings.restTimerSec)}
          onChange={(v) => setSettings({ restTimerSec: Number(v) })}
          options={['0', '60', '90', '120', '180'].map((v) => ({ value: v, label: v === '0' ? t('settings.restOff') : `${v} s` }))}
        />
      </Card>

      <AccountSection />

      <Card>
        <ListItem icon="barbell-outline" title={t('settings.library')} onPress={() => router.push('/exercises')} />
        <ListItem icon="shield-checkmark-outline" title={t('settings.privacy')} onPress={() => router.push('/privacy')} />
      </Card>

      <Card>
        <H2>{t('settings.data')}</H2>
        <Button kind="secondary" icon="download-outline" title={t('settings.exportCsv')} onPress={() => void exportWorkoutsCsv()} />
        <Button kind="secondary" icon="download-outline" title={t('settings.exportBodyweightCsv')} onPress={() => void exportBodyweightCsv()} />
        <Button kind="secondary" icon="document-text-outline" title={t('settings.exportJson')} onPress={() => void exportAllJson()} />
        {!signedIn ? <Button kind="danger" icon="trash-outline" title={t('settings.deleteLocal')} onPress={() => void deleteLocalData()} /> : null}
      </Card>
      <Muted>{t('settings.version', { version: Constants.expoConfig?.version ?? '1.0.0' })}</Muted>
    </Screen>
  );
}
