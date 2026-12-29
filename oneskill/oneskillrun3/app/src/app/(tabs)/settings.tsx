import { router } from 'expo-router';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { useDialogs } from '../../components/Dialogs';
import { Banner, Button, Card, Field, Row, Screen, Segmented, Txt } from '../../components/ui';
import { bodyweightToCsv, workoutsToCsv } from '../../core/csv';
import { generateSampleData } from '../../core/sampleData';
import type { ThemePreference, WeightUnit } from '../../core/types';
import { formatAgo, t } from '../../i18n';
import { ApiError } from '../../state/api';
import { exportTextFile } from '../../state/fileExport';
import { useBodyweights, useExercises, useSettings, useStore, useWorkouts } from '../../state/store';
import { deleteAccount, exportAccountJson, signOut, syncNow } from '../../state/syncService';
import { useTheme } from '../../theme';
import { useNow } from '../../hooks';

export default function SettingsScreen() {
  const th = useTheme();
  const settings = useSettings();
  const updateSettings = useStore((s) => s.updateSettings);
  const account = useStore((s) => s.account);
  const syncMeta = useStore((s) => s.syncMeta);
  const syncStatus = useStore((s) => s.syncStatus);
  const pending = useStore((s) => Object.keys(s.dirty).length);
  const eraseLocalData = useStore((s) => s.eraseLocalData);
  const workouts = useWorkouts();
  const bodyweights = useBodyweights();
  const { byId } = useExercises();
  const { confirm, prompt, toast } = useDialogs();
  const now = useNow(10000);
  const [restText, setRestText] = useState(String(settings.restTimerSeconds));

  const errMsg = (e: unknown) => (e instanceof ApiError && e.status === 0 ? t('auth.offline') : (e as Error).message);
  const stamp = new Date().toISOString().slice(0, 10);

  return (
    <Screen>
      <Card>
        <Txt variant="h3" style={{ marginBottom: 8 }}>{t('settings.units')}</Txt>
        <Segmented<WeightUnit> label={t('settings.units')} value={settings.unit} onChange={(unit) => updateSettings({ unit })} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} />
        <Txt variant="h3" style={{ marginBottom: 8 }}>{t('settings.theme')}</Txt>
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
        <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <Txt style={{ flex: 1 }}>{t('settings.restTimer')}</Txt>
          <Switch
            value={settings.restTimerEnabled}
            onValueChange={(v) => updateSettings({ restTimerEnabled: v })}
            accessibilityLabel={t('settings.restTimer')}
            trackColor={{ true: th.primary, false: th.border }}
          />
        </Row>
        {settings.restTimerEnabled ? (
          <Field
            label={t('settings.restSeconds')}
            value={restText}
            keyboardType="number-pad"
            inputMode="numeric"
            onChangeText={(v) => {
              setRestText(v);
              const n = Number(v);
              if (Number.isInteger(n) && n >= 5 && n <= 900) updateSettings({ restTimerSeconds: n });
            }}
          />
        ) : null}
      </Card>

      <Card>
        <Txt variant="h3" style={{ marginBottom: 8 }}>{t('settings.account')}</Txt>
        {syncStatus.sessionExpired && !account ? <Banner>{t('settings.sessionExpired')}</Banner> : null}
        {account ? (
          <>
            <Txt style={{ marginBottom: 4 }}>{t('settings.signedInAs', { email: account.email })}</Txt>
            <Txt variant="muted" accessibilityLiveRegion="polite">
              {syncStatus.state === 'syncing'
                ? t('settings.syncing')
                : syncMeta.lastSyncAt
                  ? t('settings.lastSync', { time: formatAgo(now - syncMeta.lastSyncAt) })
                  : t('settings.neverSynced')}
              {pending ? ` · ${t('settings.pending', { n: pending })}` : ''}
            </Txt>
            {syncStatus.state === 'error' ? (
              <Banner>{t('settings.syncError', { error: syncStatus.error === 'offline' ? t('auth.offline') : syncStatus.error ?? '' })}</Banner>
            ) : null}
            {syncStatus.conflictCopies ? <Banner tone="info">{t('settings.conflictCopies', { n: syncStatus.conflictCopies })}</Banner> : null}
            <View style={{ gap: 8, marginTop: 10 }}>
              <Button title={t('settings.syncNow')} onPress={() => void syncNow()} disabled={syncStatus.state === 'syncing'} />
              <Button title={t('settings.changePassword')} variant="secondary" onPress={() => router.push('/account?mode=change')} />
              <Button
                title={t('settings.signOut')}
                variant="secondary"
                onPress={async () => {
                  if (await confirm({ title: t('settings.signOutTitle'), message: t('settings.signOutMsg'), confirmLabel: t('settings.signOut') })) await signOut();
                }}
              />
            </View>
          </>
        ) : (
          <>
            <Txt variant="muted" style={{ marginBottom: 10 }}>{t('settings.notSignedIn')}</Txt>
            <Button title={t('settings.signIn')} onPress={() => router.push('/account')} />
          </>
        )}
      </Card>

      <Card>
        <Txt variant="h3" style={{ marginBottom: 8 }}>{t('settings.data')}</Txt>
        <View style={{ gap: 8 }}>
          <Button
            title={t('settings.exportCsv')}
            variant="secondary"
            onPress={async () => {
              await exportTextFile(`liftlog-workouts-${stamp}.csv`, workoutsToCsv(workouts, byId, settings.unit), 'text/csv');
              toast(t('settings.exported'));
            }}
          />
          <Button
            title={t('settings.exportBodyweight')}
            variant="secondary"
            onPress={async () => {
              await exportTextFile(`liftlog-bodyweight-${stamp}.csv`, bodyweightToCsv(bodyweights, settings.unit), 'text/csv');
              toast(t('settings.exported'));
            }}
          />
          {account ? (
            <Button
              title={t('settings.exportAccount')}
              variant="secondary"
              onPress={async () => {
                try {
                  await exportTextFile(`liftlog-account-${stamp}.json`, await exportAccountJson(), 'application/json');
                  toast(t('settings.exported'));
                } catch (e) {
                  toast(errMsg(e));
                }
              }}
            />
          ) : null}
          <Button title={t('settings.privacy')} variant="ghost" onPress={() => router.push('/privacy')} />
          {account ? (
            <Button
              title={t('settings.deleteAccount')}
              variant="danger"
              onPress={async () => {
                const pw = await prompt({
                  title: t('settings.deleteAccountTitle'),
                  message: t('settings.deleteAccountMsg'),
                  input: { label: t('auth.password'), secure: true },
                  confirmLabel: t('settings.deleteAccount'),
                  destructive: true,
                });
                if (!pw) return;
                try {
                  await deleteAccount(pw);
                  toast(t('settings.deleteAccount') + ' ✓');
                } catch (e) {
                  toast(errMsg(e));
                }
              }}
            />
          ) : (
            <Button
              title={t('settings.deleteLocal')}
              variant="danger"
              onPress={async () => {
                if (await confirm({ title: t('settings.deleteLocalTitle'), message: t('settings.deleteLocalMsg'), confirmLabel: t('common.delete'), destructive: true })) {
                  eraseLocalData();
                  toast(t('settings.deleteLocal') + ' ✓');
                }
              }}
            />
          )}
        </View>
      </Card>
      {__DEV__ ? (
        <Card>
          <Txt variant="h3" style={{ marginBottom: 8 }}>Developer</Txt>
          <Button
            title="Load sample data (12 weeks)"
            variant="secondary"
            onPress={() => {
              const data = generateSampleData(Date.now());
              const put = useStore.getState().put;
              data.templates.forEach((x) => put('templates', x));
              data.workouts.forEach((x) => put('workouts', x));
              data.bodyweights.forEach((x) => put('bodyweights', x));
              toast(`Loaded ${data.workouts.length} workouts`);
            }}
          />
        </Card>
      ) : null}
      <Txt variant="small">{t('settings.about')}</Txt>
    </Screen>
  );
}
