import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { showToast } from '../components/Dialog';
import { Button, Card, ErrorText, Field, H2, Notice, P, Screen } from '../components/ui';
import { api, ApiError, NetworkError, type AuthResponse } from '../lib/api';
import { t } from '../i18n';
import { onSignedIn } from '../state/sync';

type Mode = 'signIn' | 'register' | 'forgot' | 'reset';

function message(e: unknown): string {
  if (e instanceof NetworkError) return t('auth.networkError');
  if (e instanceof ApiError) return e.message;
  return String(e);
}

/** Optional account: sign in, register, password reset (FR-31, FR-32, NFR-20). */
export default function Account() {
  const params = useLocalSearchParams<{ mode?: Mode; token?: string }>();
  const [mode, setMode] = useState<Mode>(params.mode ?? 'signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState(params.token ?? '');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const go = (m: Mode) => {
    setMode(m);
    setError(null);
    setInfo(null);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const done = (res: AuthResponse) => {
    onSignedIn(res);
    showToast(t('auth.success'));
    if (router.canGoBack()) router.back();
    else router.replace('/settings');
  };

  const submit = () =>
    run(async () => {
      if (mode === 'signIn') done(await api<AuthResponse>('POST', '/auth/login', { email, password }));
      else if (mode === 'register') done(await api<AuthResponse>('POST', '/auth/register', { email, password }));
      else if (mode === 'forgot') {
        await api('POST', '/auth/forgot-password', { email });
        setInfo(t('auth.resetSent'));
        setMode('reset');
      } else done(await api<AuthResponse>('POST', '/auth/reset-password', { token: code, password }));
    });

  const platform = (provider: 'apple' | 'google') =>
    run(async () => done(await api<AuthResponse>('POST', '/auth/platform', { provider, email })));

  const title =
    mode === 'signIn' ? t('auth.signIn') : mode === 'register' ? t('auth.register') : mode === 'forgot' ? t('auth.forgotTitle') : t('auth.resetTitle');

  return (
    <Screen>
      <Stack.Screen options={{ title }} />
      <Card>
        <H2>{title}</H2>
        {mode === 'forgot' && <P muted style={{ marginBottom: 8 }}>{t('auth.forgotInfo')}</P>}
        {info && <Notice icon="mail-outline">{info}</Notice>}
        {mode !== 'reset' && (
          <Field
            label={t('auth.email')}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            inputMode="email"
            textContentType="emailAddress"
            testID="auth-email"
          />
        )}
        {mode === 'reset' && <Field label={t('auth.resetCode')} value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} testID="auth-code" />}
        {mode !== 'forgot' && (
          <Field
            label={mode === 'reset' ? t('auth.newPassword') : t('auth.password')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
            textContentType={mode === 'signIn' ? 'password' : 'newPassword'}
            hint={mode === 'signIn' ? undefined : t('auth.passwordHint')}
            onSubmitEditing={submit}
            testID="auth-password"
          />
        )}
        {mode === 'register' && <P muted style={{ marginBottom: 8 }}>{t('auth.consent')}</P>}
        {error && <ErrorText>{error}</ErrorText>}
        <Button
          label={mode === 'signIn' ? t('auth.signIn') : mode === 'register' ? t('auth.register') : mode === 'forgot' ? t('auth.sendReset') : t('auth.setPassword')}
          onPress={submit}
          loading={busy}
          testID="auth-submit"
        />
        {mode === 'signIn' && (
          <>
            <Button variant="ghost" label={t('auth.forgot')} onPress={() => go('forgot')} />
            <Button variant="ghost" label={t('auth.noAccount')} onPress={() => go('register')} testID="go-register" />
          </>
        )}
        {mode === 'register' && <Button variant="ghost" label={t('auth.haveAccount')} onPress={() => go('signIn')} />}
        {(mode === 'forgot' || mode === 'reset') && <Button variant="ghost" label={t('auth.backToSignIn')} onPress={() => go('signIn')} />}
        <Button variant="ghost" label={t('privacy.title')} onPress={() => router.push('/privacy')} />
      </Card>
      {(mode === 'signIn' || mode === 'register') && (
        <Card>
          <P muted style={{ textAlign: 'center', marginBottom: 6 }}>{t('auth.or')}</P>
          <Button variant="secondary" icon="logo-apple" label={t('auth.withApple')} onPress={() => platform('apple')} disabled={busy} />
          <Button variant="secondary" icon="logo-google" label={t('auth.withGoogle')} onPress={() => platform('google')} disabled={busy} />
          <Notice>{t('auth.mockNotice')}</Notice>
        </Card>
      )}
    </Screen>
  );
}
