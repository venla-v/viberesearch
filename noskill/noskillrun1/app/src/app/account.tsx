import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { api } from '../api/client';
import { strings } from '../i18n';
import { onSignedIn } from '../store/syncEngine';
import { Body, Button, Card, Field, Gap, Heading, Notice, Screen, Small } from '../ui/components';
import { showToast } from '../ui/toast';

const s = strings.auth;
type Mode = 'signin' | 'signup' | 'forgot';

export default function AccountScreen() {
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mockEmail, setMockEmail] = useState('');

  const go = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submit = () =>
    go(async () => {
      if (mode === 'forgot') {
        await api.forgotPassword(email.trim());
        setInfo(s.linkSent);
        return;
      }
      const res = mode === 'signup' ? await api.register(email.trim(), password) : await api.login(email.trim(), password);
      await onSignedIn(res.token, res.user);
      showToast(strings.settings.signedInAs(res.user.email));
      router.back();
    });

  const provider = (p: 'google' | 'apple') =>
    go(async () => {
      const res = await api.oauth(p, mockEmail.trim() || email.trim());
      await onSignedIn(res.token, res.user);
      showToast(strings.settings.signedInAs(res.user.email));
      router.back();
    });

  const title = mode === 'signup' ? s.signUp : mode === 'forgot' ? s.forgotTitle : s.signIn;

  return (
    <>
      <Stack.Screen options={{ title }} />
      <Screen>
        <Heading level={1}>{title}</Heading>
        {mode === 'forgot' ? <Body muted>{s.forgotHelp}</Body> : <Body muted>{s.why}</Body>}
        <Gap h={12} />
        {error ? <Notice tone="error">{error}</Notice> : null}
        {info ? <Notice>{info}</Notice> : null}
        <Card>
          <Field
            testID="auth-email"
            label={s.email}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            inputMode="email"
            textContentType="emailAddress"
          />
          {mode !== 'forgot' ? (
            <Field
              testID="auth-password"
              label={s.password}
              hint={mode === 'signup' ? s.passwordHint : undefined}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              textContentType={mode === 'signup' ? 'newPassword' : 'password'}
              onSubmitEditing={submit}
            />
          ) : null}
          {mode === 'signup' ? <Small style={{ marginBottom: 6 }}>{s.mergeNote}</Small> : null}
          {mode === 'signup' ? <Small style={{ marginBottom: 12 }}>{s.consent}</Small> : null}
          <Button testID="auth-submit" label={mode === 'forgot' ? s.sendLink : title} loading={busy} onPress={submit} disabled={!email.trim() || (mode !== 'forgot' && !password)} />
          {mode === 'signup' ? <Button variant="ghost" label={strings.settings.privacy} onPress={() => router.push('/privacy')} /> : null}
        </Card>

        {mode === 'signin' ? (
          <>
            <Button variant="ghost" label={s.forgot} onPress={() => setMode('forgot')} />
            <Button testID="switch-signup" variant="ghost" label={s.switchToSignUp} onPress={() => setMode('signup')} />
          </>
        ) : mode === 'signup' ? (
          <Button variant="ghost" label={s.switchToSignIn} onPress={() => setMode('signin')} />
        ) : (
          <>
            <Button variant="ghost" label={s.haveCode} onPress={() => router.push('/reset-password')} />
            <Button variant="ghost" label={s.switchToSignIn} onPress={() => { setInfo(null); setMode('signin'); }} />
          </>
        )}

        {mode !== 'forgot' ? (
          <Card>
            <Body muted style={{ textAlign: 'center', marginBottom: 8 }}>{s.or}</Body>
            <Small style={{ marginBottom: 8 }}>{s.mockProviderNote}</Small>
            <Field label={s.mockEmail} value={mockEmail} onChangeText={setMockEmail} autoCapitalize="none" keyboardType="email-address" inputMode="email" placeholder={email || 'you@example.com'} />
            <View style={{ gap: 8 }}>
              {Platform.OS !== 'android' ? (
                <Button variant="secondary" icon="logo-apple" label={s.apple} disabled={busy || !(mockEmail.trim() || email.trim())} onPress={() => provider('apple')} />
              ) : null}
              <Button variant="secondary" icon="logo-google" label={s.google} disabled={busy || !(mockEmail.trim() || email.trim())} onPress={() => provider('google')} />
            </View>
          </Card>
        ) : null}
      </Screen>
    </>
  );
}
