import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../../api/client';
import { bodyweightToCsv, workoutsToCsv } from '../../core/csv';
import { collectChanges } from '../../core/sync';
import { formatDateTime, strings } from '../../i18n';
import { actions, exerciseMap, resetLocalData, useStore } from '../../store/store';
import { deleteAccount, signOut, syncNow } from '../../store/syncEngine';
import { Body, Button, Card, Field, Gap, Heading, ListRow, Notice, Screen, Segmented, Small } from '../../ui/components';
import { confirm, notify } from '../../ui/dialogs';
import { exportTextFile } from '../../ui/exportFile';
import { showToast } from '../../ui/toast';

const s = strings.settings;

export default function Settings() {
  const settings = useStore((st) => st.settings);
  const account = useStore((st) => st.account);
  const sync = useStore((st) => st.sync);
  const state = useStore();
  const pending = collectChanges(actions.getSyncData()).length;
  const [busy, setBusy] = useState<string | null>(null);
  const [pw, setPw] = useState<{ current: string; next: string } | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      notify(strings.common.error, (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const stamp = new Date().toISOString().slice(0, 10);

  return (
    <Screen>
      <Card>
        <Heading level={3}>{s.units}</Heading>
        <Segmented
          label={s.units}
          options={[
            { value: 'kg', label: 'kg' },
            { value: 'lb', label: 'lb' },
          ]}
          value={settings.unit}
          onChange={actions.setUnit}
        />
        <Heading level={3}>{s.restTimer}</Heading>
        <Segmented
          label={s.restTimer}
          options={['0', '60', '90', '120', '180'].map((v) => ({ value: v, label: v === '0' ? s.restTimerOff : `${Number(v) / 60} min` }))}
          value={String(settings.restTimerSec)}
          onChange={(v) => actions.setRestTimer(Number(v))}
          wrap
        />
        <Small>{s.restTimerHint}</Small>
      </Card>

      <Card>
        <Heading level={3}>{s.account}</Heading>
        {sync.error ? <Notice tone="error">{sync.error}</Notice> : null}
        {!account ? (
          <>
            <Body muted>{s.notSignedIn}</Body>
            <Gap h={12} />
            <Button testID="go-sign-in" icon="person-circle-outline" label={s.signInCta} onPress={() => router.push('/account')} />
          </>
        ) : (
          <>
            <Body>{s.signedInAs(account.email)}</Body>
            <Small>
              {sync.status === 'syncing'
                ? s.syncing
                : sync.status === 'offline'
                  ? s.offline
                  : sync.lastSyncAt
                    ? s.lastSync(formatDateTime(sync.lastSyncAt))
                    : s.neverSynced}
            </Small>
            {pending > 0 ? <Small>{s.pending(pending)}</Small> : null}
            <Gap h={12} />
            <Button testID="sync-now" icon="sync" variant="secondary" label={s.syncNow} loading={sync.status === 'syncing'} onPress={() => void syncNow()} />
            <Gap h={8} />
            {account.hasPassword ? (
              pw ? (
                <View style={{ marginTop: 8 }}>
                  <Field label={s.currentPassword} value={pw.current} onChangeText={(v) => setPw({ ...pw, current: v })} secureTextEntry autoComplete="current-password" />
                  <Field label={s.newPassword} hint={strings.auth.passwordHint} value={pw.next} onChangeText={(v) => setPw({ ...pw, next: v })} secureTextEntry autoComplete="new-password" error={pwErr} />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button
                      label={strings.common.save}
                      loading={busy === 'pw'}
                      style={{ flex: 1 }}
                      onPress={() =>
                        run('pw', async () => {
                          try {
                            await api.changePassword(account.token, pw.current, pw.next);
                            setPw(null);
                            setPwErr(null);
                            showToast(s.passwordChanged);
                          } catch (e) {
                            setPwErr((e as Error).message);
                          }
                        })
                      }
                    />
                    <Button variant="secondary" label={strings.common.cancel} style={{ flex: 1 }} onPress={() => setPw(null)} />
                  </View>
                </View>
              ) : (
                <Button variant="ghost" icon="key-outline" label={s.changePassword} onPress={() => setPw({ current: '', next: '' })} />
              )
            ) : null}
            <Button
              testID="sign-out"
              variant="secondary"
              icon="log-out-outline"
              label={s.signOut}
              loading={busy === 'signout'}
              onPress={async () => {
                const ok = await confirm({
                  title: s.signOutConfirmTitle,
                  message: pending > 0 ? `${s.signOutConfirm}\n\n${s.signOutUnsynced}` : s.signOutConfirm,
                  confirmLabel: s.signOut,
                  cancelLabel: strings.common.cancel,
                  destructive: pending > 0,
                });
                if (ok) await run('signout', signOut);
              }}
            />
          </>
        )}
      </Card>

      <Card>
        <Heading level={3}>{s.data}</Heading>
        <Button
          testID="export-workouts"
          variant="secondary"
          icon="download-outline"
          label={s.exportWorkouts}
          onPress={() =>
            run('csv', () =>
              exportTextFile(`liftlog-workouts-${stamp}.csv`, workoutsToCsv(state.workouts, [...exerciseMap(state).values()], settings.unit), 'text/csv'),
            )
          }
        />
        <Gap h={8} />
        <Button
          variant="secondary"
          icon="download-outline"
          label={s.exportBodyweight}
          onPress={() => run('bw', () => exportTextFile(`liftlog-bodyweight-${stamp}.csv`, bodyweightToCsv(state.bodyweights, settings.unit), 'text/csv'))}
        />
        <Gap h={8} />
        <Button
          variant="secondary"
          icon="document-text-outline"
          label={s.exportAll}
          loading={busy === 'json'}
          onPress={() =>
            run('json', async () => {
              const local = {
                exportedAt: new Date().toISOString(),
                settings: state.settings,
                customExercises: state.customExercises,
                templates: state.templates.filter((t) => !t.deletedAt),
                workouts: state.workouts.filter((w) => !w.deletedAt),
                bodyweights: state.bodyweights.filter((b) => !b.deletedAt),
              };
              const server = account ? await api.exportAccount(account.token).catch(() => null) : null;
              await exportTextFile(`liftlog-export-${stamp}.json`, JSON.stringify({ device: local, account: server }, null, 2), 'application/json');
            })
          }
        />
        <Gap />
        {account ? (
          <Button
            testID="delete-account"
            variant="danger"
            icon="trash-outline"
            label={s.deleteAccount}
            loading={busy === 'delacc'}
            onPress={async () => {
              const ok = await confirm({
                title: s.deleteAccountConfirmTitle,
                message: s.deleteAccountConfirm,
                confirmLabel: s.deleteAccount,
                cancelLabel: strings.common.cancel,
                destructive: true,
              });
              if (ok)
                await run('delacc', async () => {
                  await deleteAccount();
                  showToast(s.accountDeleted);
                });
            }}
          />
        ) : null}
        <Gap h={8} />
        <Button
          testID="delete-local"
          variant="danger"
          icon="phone-portrait-outline"
          label={s.deleteLocal}
          onPress={async () => {
            const ok = await confirm({
              title: s.deleteLocalConfirmTitle,
              message: account ? `${s.deleteLocalConfirm}\n\n${s.signOutConfirm}` : s.deleteLocalConfirm,
              confirmLabel: strings.common.delete,
              cancelLabel: strings.common.cancel,
              destructive: true,
            });
            if (ok) {
              await (account ? signOut() : resetLocalData());
              showToast(s.localDeleted);
            }
          }}
        />
      </Card>

      <Card>
        <ListRow icon="shield-checkmark-outline" title={s.privacy} onPress={() => router.push('/privacy')} />
        <ListRow icon="information-circle-outline" title={s.about} subtitle={s.version(Constants.expoConfig?.version ?? '1.0.0')} />
        {__DEV__ ? (
          <Button
            testID="add-sample-data"
            variant="ghost"
            icon="flask-outline"
            label={s.sampleData}
            onPress={() => {
              actions.addSampleData();
              showToast(s.sampleDataAdded);
            }}
          />
        ) : null}
      </Card>
    </Screen>
  );
}
