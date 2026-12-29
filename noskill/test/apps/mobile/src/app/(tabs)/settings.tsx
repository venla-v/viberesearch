import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Body, Button, Card, H2, PromptModal, Row, Screen, Segmented } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { useApp, useData } from '../../lib/AppContext';
import { appConfig } from '../../lib/config';
import { crashReportingAvailable, disableCrashReporting, initCrashReporting, reportError } from '../../lib/errorReporting';
import { exportAccountJson, exportCsv } from '../../lib/exportData';
import { fmtDate, fmtTime } from '../../lib/format';
import { useTheme } from '../../lib/theme';

const REST_OPTIONS = [60, 90, 120, 180];

export default function Settings() {
  const { t } = useTranslation();
  const theme = useTheme();
  const app = useApp();
  const { settings, mutate, store, api, signedIn, email, syncStatus, lastSyncAt } = app;
  const { data: consent, reload } = useData(async (s) => (await s.getMeta('crashReportingConsent')) === 'true');
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      reportError(e);
      Alert.alert(t('common.error'), e instanceof ApiError ? t(`errors.${e.code}`, { defaultValue: t('errors.generic') }) : t('errors.generic'));
    } finally {
      setBusy(null);
    }
  };

  const signOut = () =>
    run('signout', async () => {
      await app.syncNow();
      const dirty = await store.countDirty();
      const doSignOut = async () => {
        await api.logout();
        await store.clearAllData();
        await app.refreshSettings();
      };
      if (dirty > 0) {
        Alert.alert(t('settings.unsyncedTitle'), t('settings.unsyncedBody', { count: dirty }), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('settings.signOutAnyway'), style: 'destructive', onPress: () => void doSignOut() },
        ]);
      } else {
        Alert.alert(t('settings.signOutTitle'), t('settings.signOutBody'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('settings.signOut'), style: 'destructive', onPress: () => void doSignOut() },
        ]);
      }
    });

  const deleteAccount = (password: string) =>
    run('delete', async () => {
      setDeleting(false);
      await api.deleteAccount(password || undefined);
      await store.clearAllData();
      await app.refreshSettings();
      Alert.alert(t('settings.accountDeleted'));
    });

  const deleteLocal = () =>
    Alert.alert(t('settings.deleteLocalTitle'), t('settings.deleteLocalBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          await store.clearAllData();
          await app.refreshSettings();
        },
      },
    ]);

  const setConsent = async (value: boolean) => {
    await store.setMeta('crashReportingConsent', value ? 'true' : 'false');
    if (value) await initCrashReporting(true);
    else await disableCrashReporting();
    reload();
  };

  return (
    <Screen>
      <Card>
        <H2>{t('settings.units')}</H2>
        <Segmented
          label={t('settings.units')}
          value={settings.units}
          onChange={async (u) => {
            await mutate((s) => s.updateSettings({ units: u }));
            await app.refreshSettings();
          }}
          options={[
            { value: 'kg', label: t('settings.kg') },
            { value: 'lb', label: t('settings.lb') },
          ]}
        />
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <View style={{ flex: 1 }}>
            <H2>{t('settings.restTimer')}</H2>
            <Body muted>{t('settings.restTimerHint')}</Body>
          </View>
          <Switch
            accessibilityLabel={t('settings.restTimer')}
            value={settings.restTimerEnabled}
            onValueChange={async (v) => {
              await mutate((s) => s.updateSettings({ restTimerEnabled: v }));
              await app.refreshSettings();
            }}
          />
        </Row>
        {settings.restTimerEnabled ? (
          <Segmented
            label={t('settings.restDuration')}
            value={String(settings.restTimerSeconds)}
            onChange={async (v) => {
              await mutate((s) => s.updateSettings({ restTimerSeconds: Number(v) }));
              await app.refreshSettings();
            }}
            options={REST_OPTIONS.map((s) => ({ value: String(s), label: s < 120 ? `${s}s` : `${s / 60} min` }))}
          />
        ) : null}
      </Card>

      <Card>
        <H2>{t('settings.account')}</H2>
        {signedIn ? (
          <>
            <Body>{t('settings.signedInAs', { email: email ?? t('settings.appleOrGoogle') })}</Body>
            <Body muted accessibilityLiveRegion="polite">
              {t(`sync.${syncStatus}`)}
              {lastSyncAt ? ` · ${t('sync.last', { when: `${fmtDate(lastSyncAt)} ${fmtTime(lastSyncAt)}` })}` : ''}
            </Body>
            <Button title={t('settings.syncNow')} variant="secondary" loading={syncStatus === 'syncing'} onPress={() => void app.syncNow()} />
            <Button title={t('settings.changePassword')} variant="secondary" onPress={() => router.push('/account/change-password')} />
            <Button title={t('settings.exportAccount')} variant="secondary" loading={busy === 'export'} onPress={() => run('export', () => exportAccountJson(api))} />
            <Button title={t('settings.signOut')} variant="secondary" loading={busy === 'signout'} onPress={signOut} />
            <Button title={t('settings.deleteAccount')} variant="danger" loading={busy === 'delete'} onPress={() =>
              Alert.alert(t('settings.deleteAccountTitle'), t('settings.deleteAccountBody'), [
                { text: t('common.cancel'), style: 'cancel' },
                { text: t('common.continue'), style: 'destructive', onPress: () => setDeleting(true) },
              ])
            } />
          </>
        ) : (
          <>
            <Body>{t('settings.localOnly')}</Body>
            <Button title={t('settings.signIn')} onPress={() => router.push('/account/sign-in')} />
            <Button title={t('settings.createAccount')} variant="secondary" onPress={() => router.push('/account/register')} />
          </>
        )}
      </Card>

      <Card>
        <H2>{t('settings.data')}</H2>
        <Button title={t('settings.exportWorkouts')} variant="secondary" loading={busy === 'csv1'} onPress={() => run('csv1', () => exportCsv(store, 'workouts'))} />
        <Button title={t('settings.exportBodyweight')} variant="secondary" loading={busy === 'csv2'} onPress={() => run('csv2', () => exportCsv(store, 'bodyweight'))} />
        {!signedIn ? <Button title={t('settings.deleteLocal')} variant="danger" onPress={deleteLocal} /> : null}
      </Card>

      <Card>
        <H2>{t('settings.privacy')}</H2>
        {crashReportingAvailable() ? (
          <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}>
              <Body>{t('settings.crashReports')}</Body>
              <Body muted>{t('settings.crashReportsHint')}</Body>
            </View>
            <Switch accessibilityLabel={t('settings.crashReports')} value={consent === true} onValueChange={setConsent} />
          </Row>
        ) : null}
        <Button title={t('settings.privacySummary')} variant="secondary" onPress={() => router.push('/privacy')} />
        {appConfig.privacyPolicyUrl ? (
          <Button title={t('settings.privacyPolicy')} variant="ghost" onPress={() => void Linking.openURL(appConfig.privacyPolicyUrl)} />
        ) : null}
      </Card>

      <Body muted style={{ textAlign: 'center', color: theme.textMuted }}>
        {t('settings.version', { version: Constants.expoConfig?.version ?? '?', variant: appConfig.variant })}
      </Body>

      <PromptModal
        visible={deleting}
        title={t('settings.deleteAccountTitle')}
        label={t('settings.deletePasswordLabel')}
        secure
        confirmLabel={t('settings.deleteForever')}
        onCancel={() => setDeleting(false)}
        onSubmit={deleteAccount}
      />
    </Screen>
  );
}
