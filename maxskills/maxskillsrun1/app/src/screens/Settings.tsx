import React, { useState } from 'react';
import { Platform, Share } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { getState, setUnit, useStore, wipeLocal } from '../store';
import { Button, Card, confirm, Field, H2, notify, Row, Screen, Txt } from '../ui';
import { t } from '../i18n';
import { ApiError, deleteAccount, forgotPassword, resetPassword, signIn, signOut, syncNow } from '../api';
import { toCsv } from '../logic/csv';

const errText = (e: unknown) => t.settings.errors[e instanceof ApiError ? e.message : 'network'] ?? t.settings.errors.network;

function exportCsv() {
  const csv = toCsv(getState().data);
  if (Platform.OS === 'web') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `workouts-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  } else {
    Share.share({ title: 'workouts.csv', message: csv });
  }
}

function AccountCard() {
  const account = useStore((s) => s.account);
  const [mode, setModeRaw] = useState<'signin' | 'forgot' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  // Never carry a typed password across modes (e.g. old password into the reset form).
  const setMode = (m: typeof mode) => { setModeRaw(m); setPassword(''); setCode(''); };

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true); setMsg('');
    try { await fn(); if (ok) setMsg(ok); } catch (e) { setMsg(errText(e)); } finally { setBusy(false); }
  };

  if (account) {
    return (
      <Card>
        <H2>{t.settings.account}</H2>
        <Txt>{t.settings.signedInAs(account.email)}</Txt>
        <Txt muted style={{ marginBottom: 10 }}>{account.lastSyncAt ? t.settings.lastSync(new Date(account.lastSyncAt).toLocaleString()) : t.settings.neverSynced}</Txt>
        {msg ? <Txt style={{ marginBottom: 8 }} >{msg}</Txt> : null}
        <Row wrap>
          <Button label={t.settings.syncNow} disabled={busy} onPress={() => run(syncNow)} />
          <Button label={t.settings.signOut} disabled={busy} onPress={() => confirm(t.settings.signOutQ, t.settings.signOutMsg, t.settings.signOut, () => run(signOut))} />
        </Row>
        <Button variant="danger" label={t.settings.deleteAccount} disabled={busy} style={{ marginTop: 10 }}
          onPress={() => confirm(t.settings.deleteAccountQ, t.settings.deleteAccountMsg, t.common.delete, () => run(deleteAccount))} />
      </Card>
    );
  }

  return (
    <Card>
      <H2>{t.settings.account}</H2>
      <Txt muted style={{ marginBottom: 10 }}>{t.settings.noAccount}</Txt>
      <Field label={t.settings.email} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" inputMode="email" />
      {mode === 'reset' && <Field label={t.settings.code} value={code} onChangeText={setCode} inputMode="numeric" autoComplete="one-time-code" />}
      {mode !== 'forgot' && (
        <Field label={mode === 'reset' ? t.settings.newPassword : t.settings.password} value={password} onChangeText={setPassword} secureTextEntry
          autoComplete={mode === 'reset' ? 'new-password' : 'current-password'} />
      )}
      {msg ? <Txt style={{ marginBottom: 8 }} >{msg}</Txt> : null}
      {mode === 'signin' && (
        <>
          <Row>
            <Button variant="primary" label={t.settings.signIn} disabled={busy} style={{ flex: 1 }} onPress={() => run(async () => { await signIn('login', email, password); setPassword(''); })} />
            <Button label={t.settings.signUp} disabled={busy} style={{ flex: 1 }} onPress={() => run(async () => { await signIn('signup', email, password); setPassword(''); })} />
          </Row>
          <Button variant="ghost" label={t.settings.forgot} onPress={() => { setMode('forgot'); setMsg(''); }} />
        </>
      )}
      {mode === 'forgot' && (
        <>
          <Button variant="primary" label={t.settings.sendCode} disabled={busy}
            onPress={() => run(async () => { await forgotPassword(email); setMode('reset'); }, t.settings.codeSent)} />
          <Button variant="ghost" label={t.common.cancel} onPress={() => setMode('signin')} />
        </>
      )}
      {mode === 'reset' && (
        <>
          <Button variant="primary" label={t.settings.resetPassword} disabled={busy}
            onPress={() => run(async () => { await resetPassword(email, code.trim(), password); setMode('signin'); }, t.settings.resetDone)} />
          <Button variant="ghost" label={t.common.cancel} onPress={() => setMode('signin')} />
        </>
      )}
    </Card>
  );
}

export function SettingsScreen() {
  const nav = useNavigation<any>();
  const unit = useStore((s) => s.data.settings.unit);
  const signedIn = useStore((s) => !!s.account);
  return (
    <Screen>
      <Card>
        <H2>{t.settings.units}</H2>
        <Row>
          <Button label="kg" selected={unit === 'kg'} onPress={() => setUnit('kg')} style={{ flex: 1 }} />
          <Button label="lb" selected={unit === 'lb'} onPress={() => setUnit('lb')} style={{ flex: 1 }} />
        </Row>
      </Card>
      <AccountCard />
      <Card>
        <H2>{t.settings.data}</H2>
        <Button label={t.settings.export} onPress={exportCsv} style={{ marginBottom: 10 }} />
        {!signedIn && (
          <Button variant="danger" label={t.settings.wipe} style={{ marginBottom: 10 }}
            onPress={() => confirm(t.settings.wipeQ, t.settings.wipeMsg, t.common.delete, () => { wipeLocal(); notify(t.settings.wipe); })} />
        )}
        <Button variant="ghost" label={t.settings.privacy} onPress={() => nav.navigate('Privacy')} />
      </Card>
    </Screen>
  );
}

export function PrivacyScreen() {
  return (
    <Screen>
      <H2>{t.settings.privacy}</H2>
      {t.settings.privacyText.map((p) => <Txt key={p} style={{ marginBottom: 12, lineHeight: 23 }}>{p}</Txt>)}
    </Screen>
  );
}
