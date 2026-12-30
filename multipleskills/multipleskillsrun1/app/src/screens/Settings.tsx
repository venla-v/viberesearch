import React, { useState } from 'react';
import { Platform, Share } from 'react-native';
import { useStore } from '../store';
import { useNav } from '../nav';
import { api, API_URL } from '../api';
import { toCsv } from '../logic/csv';
import { Button, Card, confirm, Field, notify, Screen, Segmented, Txt } from '../ui';

function download(name: string, text: string, type: string) {
  if (Platform.OS === 'web') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  } else {
    Share.share({ title: name, message: text });
  }
}

export function Settings() {
  const store = useStore();
  const { unit, setUnit, account, meta, syncing, sync, signOut, deleteAccount, wipeLocal, data, exerciseName } = store;
  const nav = useNav();

  const exportCsv = () => {
    const names: Record<string, string> = {};
    for (const w of data.workouts) for (const e of w.exercises ?? []) names[e.exerciseId] = exerciseName(e.exerciseId);
    download('workouts.csv', toCsv(data.workouts, names), 'text/csv');
  };
  const exportJson = () => download('gym-log-data.json', JSON.stringify(data, null, 2), 'application/json');

  return (
    <Screen title="Settings">
      <Card>
        <Txt h={2}>Units</Txt>
        <Segmented label="Weight unit" value={unit} options={[['kg', 'Kilograms (kg)'], ['lb', 'Pounds (lb)']]} onChange={setUnit} />
      </Card>

      <Card>
        <Txt h={2}>Account and sync</Txt>
        {account ? (
          <>
            <Txt>Signed in as {account.email}</Txt>
            <Txt muted accessibilityLiveRegion="polite">
              {syncing ? 'Syncing…' : meta.lastSyncAt ? `Last synced ${new Date(meta.lastSyncAt).toLocaleString()}` : 'Not synced yet'}
              {meta.error && !syncing ? ` · Last attempt failed: ${meta.error}` : ''}
            </Txt>
            <Button kind="secondary" title="Sync now" onPress={sync} disabled={syncing} />
            <Button kind="secondary" title="Sign out" onPress={async () => {
              if (!(await confirm('Sign out?', 'Your data is backed up to your account and will be removed from this device.', 'Sign out'))) return;
              if (!(await signOut()) && (await confirm('Could not sync', 'Changes made since the last sync will be lost if you sign out now.', 'Sign out anyway')))
                await signOut(true);
            }} />
            <Button kind="danger" title="Delete account" onPress={async () => {
              if (!(await confirm('Delete account?', 'Your account and all of its data will be permanently deleted from the server and this device. This cannot be undone.', 'Delete everything'))) return;
              try { await deleteAccount(); notify('Account deleted'); } catch (e: any) { notify('Could not delete account', e.message); }
            }} />
          </>
        ) : (
          <>
            <Txt muted>You are using the app without an account. Your data stays on this device. Create an account to back it up and use it on other devices.</Txt>
            <Button title="Sign in or create account" onPress={() => nav.push('auth')} />
            <Button kind="danger" title="Delete all data on this device" onPress={async () => {
              if (await confirm('Delete all data?', 'All workouts, templates and bodyweight entries on this device will be deleted. This cannot be undone.', 'Delete everything')) wipeLocal();
            }} />
          </>
        )}
      </Card>

      <Card>
        <Txt h={2}>Your data</Txt>
        <Button kind="secondary" title="Export workouts (CSV)" onPress={exportCsv} />
        <Button kind="secondary" title="Export all data (JSON)" onPress={exportJson} />
        <Button kind="ghost" title="Privacy policy" onPress={() => nav.push('privacy')} />
      </Card>
    </Screen>
  );
}

export function Auth() {
  const { signIn } = useStore();
  const nav = useNav();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (f: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await f(); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  const title = { login: 'Sign in', register: 'Create account', forgot: 'Reset password', reset: 'Choose a new password' }[mode];
  return (
    <Screen title={title}>
      {mode !== 'reset' && <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" inputMode="email" />}
      {mode === 'reset' && <Field label="Code from the email" value={code} onChangeText={setCode} autoCapitalize="characters" />}
      {mode !== 'forgot' && (
        <Field label={mode === 'reset' ? 'New password (at least 8 characters)' : mode === 'register' ? 'Password (at least 8 characters)' : 'Password'}
          value={password} onChangeText={setPassword} secureTextEntry autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
      )}
      {!!error && <Txt accessibilityRole="alert" style={{ fontWeight: '600' }}>⚠ {error}</Txt>}

      {mode === 'login' && <>
        <Button title="Sign in" disabled={busy} onPress={() => run(async () => { await signIn('login', email, password); nav.pop(); })} />
        <Button kind="secondary" title="Create an account instead" onPress={() => setMode('register')} />
        <Button kind="ghost" title="Forgot password?" onPress={() => setMode('forgot')} />
      </>}
      {mode === 'register' && <>
        <Txt muted style={{ fontSize: 14 }}>Your training and bodyweight data will be stored on our server to back it up and sync it. See the privacy policy.</Txt>
        <Button title="Create account" disabled={busy} onPress={() => run(async () => { await signIn('register', email, password); nav.pop(); })} />
        <Button kind="ghost" title="I already have an account" onPress={() => setMode('login')} />
      </>}
      {mode === 'forgot' && <>
        <Button title="Send reset code" disabled={busy} onPress={() => run(async () => { await api('/auth/forgot', { body: { email } }); setMode('reset'); })} />
        <Button kind="ghost" title="Back to sign in" onPress={() => setMode('login')} />
      </>}
      {mode === 'reset' && <>
        <Txt muted>If an account exists for {email}, we sent it a code.</Txt>
        <Button title="Set new password" disabled={busy} onPress={() => run(async () => {
          await api('/auth/reset', { body: { code, password } });
          notify('Password changed', 'Sign in with your new password. You have been signed out on other devices.');
          setMode('login');
        })} />
      </>}
      <Txt muted style={{ fontSize: 13 }}>Server: {API_URL}</Txt>
    </Screen>
  );
}

export function Privacy() {
  return (
    <Screen title="Privacy policy">
      <Txt h={2}>What we store</Txt>
      <Txt>Without an account, everything you log (workouts, templates, custom exercises, bodyweight, settings) is stored only on this device.</Txt>
      <Txt>With an account, we also store your email address, a securely hashed password, and a copy of that data on our server so it can be backed up and synced. Training and bodyweight data can be health-related, so we treat it as sensitive personal data.</Txt>
      <Txt h={2}>Why</Txt>
      <Txt>We use your data only to provide the app: logging, history, statistics and sync. The legal basis is the performance of our agreement with you (GDPR Art. 6(1)(b)) and your explicit consent when you create an account (Art. 9(2)(a)). We do not sell or share your data, and we do not use analytics.</Txt>
      <Txt h={2}>Where and how long</Txt>
      <Txt>Server data is stored in the EU, encrypted in transit and at rest. It is kept while your account is active and deleted when you delete your account.</Txt>
      <Txt h={2}>Your rights</Txt>
      <Txt>You can export your data at any time (Settings › Your data), correct it in the app, and delete your account and all data (Settings › Delete account). For other requests contact the team that operates this app.</Txt>
    </Screen>
  );
}
