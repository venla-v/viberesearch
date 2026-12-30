import { router } from 'expo-router';
import { useState } from 'react';

import { api, syncNow } from '@/api';
import { confirm, notify } from '@/confirm';
import { bodyweightCsv, workoutsCsv } from '@/core/csv';
import { exportFile } from '@/export';
import { t } from '@/i18n';
import { allExercises, useStore } from '@/store';
import { Button, Card, Divider, Input, Row, Screen, Segmented, T } from '@/ui';

type Mode = 'signin' | 'register' | 'forgot' | 'reset';

export default function Settings() {
  const unit = useStore((s) => s.settings.unit);
  const account = useStore((s) => s.account);
  const syncError = useStore((s) => s.syncError);
  const { setUnit, setAccount, clearLocalData } = useStore.getState();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try { await fn(); } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  };
  const signedIn = async (r: { token: string; email: string }) => {
    setAccount({ email: r.email, token: r.token, cursor: 0, lastPush: 0 });
    setPassword('');
    setCode('');
    await syncNow(); // uploads everything logged on this device before signing in
  };

  const submit = () => run(async () => {
    if (mode === 'register' && !consent) throw new Error(t('Please accept the privacy policy to create an account.'));
    if (mode === 'forgot') {
      await api('/auth/forgot', 'POST', { email });
      setMode('reset');
      setMessage(t('If an account exists, a reset code was sent to {email}.', { email }));
      return;
    }
    const path = mode === 'register' ? '/auth/register' : mode === 'reset' ? '/auth/reset' : '/auth/login';
    await signedIn(await api(path, 'POST', { email, password, code }));
  });

  const oauth = (provider: 'apple' | 'google') => run(async () => {
    if (!email) throw new Error(t('Enter your email first (the mock sign-in uses it as the account identity).'));
    await signedIn(await api('/auth/oauth', 'POST', { provider, email }));
  });

  const signOut = async () => {
    const wipe = await confirm(t('Sign out'), t('Also remove your workout data from this device? It stays in your account either way.'), t('Remove from device'));
    await api('/auth/logout', 'POST').catch(() => {});
    if (wipe) clearLocalData(); else setAccount(null);
  };

  const deleteAccount = async () => {
    if (!(await confirm(t('Delete account?'), t('This permanently deletes your account and all workouts, templates and bodyweight data, on the server and on this device. This cannot be undone.'), t('Delete everything')))) return;
    run(async () => {
      await api('/account', 'DELETE');
      clearLocalData();
      notify(t('Your account and all data were deleted.'));
    });
  };

  const exportCsv = async () => {
    const s = useStore.getState();
    await exportFile('workouts.csv', workoutsCsv(s.sessions, allExercises(s.exercises)), 'text/csv');
    if (s.bodyweight.some((b) => !b.deleted)) await exportFile('bodyweight.csv', bodyweightCsv(s.bodyweight), 'text/csv');
  };
  const exportAccount = () => run(async () => {
    await exportFile('account-data.json', JSON.stringify(await api('/account/export'), null, 2), 'application/json');
  });

  const wipeDevice = async () => {
    if (await confirm(t('Delete data on this device?'), account ? t('This signs you out and removes all workout data from this device. Data already synced stays in your account.') : t('You are not signed in, so this permanently deletes all your workouts, templates and bodyweight entries.'))) clearLocalData();
  };

  return (
    <Screen>

      <Card>
        <T kind="heading">{t('Weight unit')}</T>
        <Segmented label={t('Weight unit')} options={['kg', 'lb'] as const} value={unit} onChange={setUnit} />
      </Card>

      <Card>
        <T kind="heading">{t('Account and sync')}</T>
        {account ? (
          <>
            <T>{t('Signed in as {email}', { email: account.email })}</T>
            <T kind="secondary">
              {syncError ? t('Not synced: {error}', { error: syncError }) : account.lastSyncAt ? t('Last synced {time}', { time: new Date(account.lastSyncAt).toLocaleString() }) : t('Syncing…')}
            </T>
            <Row>
              <Button small title={t('Sync now')} onPress={() => run(syncNow)} disabled={busy} />
              <Button small title={t('Sign out')} onPress={signOut} />
            </Row>
          </>
        ) : (
          <>
            <T kind="secondary">{t('Optional. Without an account everything stays on this device. With one, your data is backed up and synced to other devices.')}</T>
            <Segmented label={t('Account action')} options={['signin', 'register'] as const} value={mode === 'register' ? 'register' : 'signin'} onChange={(m) => { setMode(m); setMessage(null); }} />
            <Input value={email} onChangeText={setEmail} placeholder={t('Email')} accessibilityLabel={t('Email')} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
            {mode === 'reset' && <Input value={code} onChangeText={setCode} placeholder={t('Reset code from the email')} accessibilityLabel={t('Reset code')} keyboardType="number-pad" />}
            {mode !== 'forgot' && (
              <Input value={password} onChangeText={setPassword} placeholder={mode === 'reset' ? t('New password (8+ characters)') : t('Password (8+ characters)')} accessibilityLabel={t('Password')} secureTextEntry autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} />
            )}
            {mode === 'register' && (
              <Row>
                <Button small kind={consent ? 'primary' : 'secondary'} title={consent ? '✓ ' + t('Accepted') : t('Accept')} onPress={() => setConsent(!consent)} accessibilityLabel={t('I accept the privacy policy and consent to storing my training data')} />
                <T kind="secondary" style={{ flex: 1 }}>{t('I accept the privacy policy and consent to storing my training data in my account.')}</T>
              </Row>
            )}
            <Button kind="primary" disabled={busy} onPress={submit}
              title={{ signin: t('Sign in'), register: t('Create account'), forgot: t('Send reset code'), reset: t('Set new password') }[mode]} />
            {message && <T accessibilityLiveRegion="assertive">{message}</T>}
            <Row>
              {mode === 'signin' && <Button small kind="ghost" title={t('Forgot password?')} onPress={() => setMode('forgot')} />}
              {(mode === 'forgot' || mode === 'reset') && <Button small kind="ghost" title={t('Back to sign in')} onPress={() => setMode('signin')} />}
            </Row>
            <Divider />
            <Row>
              <Button small title={t('Continue with Apple')} onPress={() => oauth('apple')} disabled={busy} />
              <Button small title={t('Continue with Google')} onPress={() => oauth('google')} disabled={busy} />
            </Row>
          </>
        )}
      </Card>

      <Card>
        <T kind="heading">{t('Your data')}</T>
        <Button small title={t('Export workouts as CSV')} onPress={exportCsv} />
        {account && <Button small title={t('Download all account data (JSON)')} onPress={exportAccount} disabled={busy} />}
        <Button small title={t('Privacy policy')} onPress={() => router.push('/privacy')} />
        <Button small kind="danger" title={t('Delete data on this device')} onPress={wipeDevice} />
        {account && <Button small kind="danger" title={t('Delete account')} onPress={deleteAccount} disabled={busy} />}
      </Card>
    </Screen>
  );
}
