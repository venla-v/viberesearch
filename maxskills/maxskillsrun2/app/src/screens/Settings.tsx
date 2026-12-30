import React, { useState } from 'react';
import { Platform, Share } from 'react-native';
import { emptyData, useStore } from '../store';
import { t } from '../i18n';
import { Body, Btn, Card, Chips, confirm, Field, fmtDateTime, H2, Muted, notify, Row, Screen } from '../ui';
import { Unit } from '../core/types';
import { exportCsv } from '../core/csv';
import { api, ApiError } from '../api';

const errorText = (e: unknown) =>
  e instanceof ApiError ? (e.code === 'offline' ? t.settings.offline : t.settings.errors[e.code] ?? e.code) : String(e);

async function shareCsv(csv: string) {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `lift-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  } else {
    await Share.share({ message: csv, title: 'lift-log.csv' });
  }
}

function AccountCard() {
  const { data, update, sync, syncState } = useStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'signin' | 'forgot' | 'reset'>('signin');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const acc = data.account;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { notify(errorText(e)); } finally { setBusy(false); }
  };
  const signIn = (register: boolean) => run(async () => {
    const res = await (register ? api.register : api.login)(email, password);
    // First sync uploads everything already on the device, so offline data is kept.
    update(d => ({ ...d, account: { email: res.email, token: res.token, cursor: 0 } }));
    setPassword('');
  });

  if (acc) {
    return (
      <Card>
        <H2>{t.settings.account}</H2>
        <Body>{t.settings.signedInAs(acc.email)}</Body>
        <Muted>{syncState === 'error' ? t.settings.syncFailed : acc.lastSyncAt ? t.settings.lastSync(fmtDateTime(acc.lastSyncAt)) : t.settings.neverSynced}</Muted>
        <Row>
          <Btn label={t.settings.syncNow} disabled={syncState === 'syncing'} onPress={sync} />
          <Btn label={t.settings.signOut} onPress={() => run(async () => {
            await api.logout(acc.token).catch(() => undefined); // signing out works offline too
            update(d => ({ ...d, account: undefined }));
          })} />
        </Row>
        <Btn kind="danger" label={t.settings.deleteAccount} disabled={busy}
          onPress={() => confirm(t.settings.deleteAccountTitle, t.settings.deleteAccountMsg, t.common.delete, () => run(async () => {
            await api.deleteAccount(acc.token);
            update(() => emptyData());
          }))} />
      </Card>
    );
  }

  return (
    <Card>
      <H2>{t.settings.account}</H2>
      {syncState === 'expired' && <Body>{t.settings.sessionExpired}</Body>}
      <Muted>{t.settings.accountIntro}</Muted>
      <Field label={t.settings.email} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" inputMode="email" />
      {mode === 'signin' && (
        <>
          <Field label={t.settings.password} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
          <Row>
            <Btn kind="primary" label={t.settings.signIn} disabled={busy} onPress={() => signIn(false)} />
            <Btn label={t.settings.register} disabled={busy} onPress={() => signIn(true)} />
          </Row>
          <Btn kind="plain" label={t.settings.forgot} onPress={() => setMode('forgot')} style={{ alignSelf: 'flex-start' }} />
        </>
      )}
      {mode === 'forgot' && (
        <Row>
          <Btn kind="primary" label={t.settings.sendCode} disabled={busy} onPress={() => run(async () => {
            await api.forgot(email);
            notify(t.settings.codeSent);
            setMode('reset');
          })} />
          <Btn label={t.common.cancel} onPress={() => setMode('signin')} />
        </Row>
      )}
      {mode === 'reset' && (
        <>
          <Field label={t.settings.code} value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} />
          <Field label={t.settings.newPassword} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
          <Row>
            <Btn kind="primary" label={t.settings.resetPassword} disabled={busy} onPress={() => run(async () => {
              await api.reset(code, password);
              notify(t.settings.resetDone);
              setPassword('');
              setCode('');
              setMode('signin');
            })} />
            <Btn label={t.common.cancel} onPress={() => setMode('signin')} />
          </Row>
        </>
      )}
    </Card>
  );
}

export function SettingsScreen() {
  const { data, update } = useStore();
  const [privacy, setPrivacy] = useState(false);
  return (
    <Screen title={t.settings.title}>
      <Card>
        <H2>{t.settings.units}</H2>
        <Chips<Unit> label={t.settings.units} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]}
          value={data.settings.unit} onChange={unit => update(d => ({ ...d, settings: { ...d.settings, unit } }))} />
      </Card>
      <AccountCard />
      <Card>
        <Btn label={t.settings.exportCsv} onPress={() => shareCsv(exportCsv(data)).catch(e => notify(String(e)))} />
        <Btn kind="plain" label={`${t.settings.privacy} ${privacy ? '▲' : '▼'}`} onPress={() => setPrivacy(!privacy)} style={{ alignSelf: 'flex-start' }} />
        {privacy && t.privacyText.map((p, i) => <Body key={i}>{p}</Body>)}
        {!data.account && (
          <Btn kind="danger" label={t.settings.deleteLocal}
            onPress={() => confirm(t.settings.deleteLocalTitle, t.settings.deleteLocalMsg, t.common.delete, () => update(() => emptyData()))} />
        )}
      </Card>
    </Screen>
  );
}
