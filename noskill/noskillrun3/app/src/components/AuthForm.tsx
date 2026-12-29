// Shared sign-in / registration form, including platform sign-in buttons
// (NFR-20). In local builds Apple/Google sign-in is a mock (see README).

import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { api, errorCode, type SessionResponse } from '../api/client';
import { t, type TKey } from '../i18n';
import { completeSignIn } from '../store/actions';
import { useAppState } from '../store/store';
import { useDialog } from './Dialog';
import { Banner, Button, Field, Screen, T } from './ui';

export function authErrorMessage(code: string): string {
  const key = `auth.errors.${code}` as TKey;
  const msg = t(key);
  return msg === key ? t('auth.errors.unknown') : msg;
}

export function AuthForm({ mode }: { mode: 'signIn' | 'register' }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [providers, setProviders] = useState<string[]>([]);
  const hasLocalData = useAppState((d) => Object.keys(d.workouts).length + Object.keys(d.templates).length > 0);
  const hadAccount = useAppState((d) => !!d.account);
  const dialog = useDialog();

  useEffect(() => {
    api
      .config()
      .then((c) => setProviders(c.providers))
      .catch(() => setProviders([]));
  }, []);

  async function finish(p: Promise<SessionResponse>) {
    setBusy(true);
    setError(null);
    try {
      const res = await p;
      await completeSignIn(res);
      router.dismissTo('/settings');
    } catch (e) {
      setError(authErrorMessage(errorCode(e)));
    } finally {
      setBusy(false);
    }
  }

  function submit() {
    if (mode === 'register') void finish(api.register(email.trim(), password));
    else void finish(api.login(email.trim(), password));
  }

  async function platform(provider: 'apple' | 'google') {
    const label = provider === 'apple' ? 'Apple' : 'Google';
    const mockEmail = await dialog.prompt({
      title: t('auth.mockProviderTitle', { provider: label }),
      message: t('auth.mockProviderMessage', { provider: label }),
      label: t('auth.email'),
      keyboardType: 'email-address',
      confirmLabel: t('auth.continueWith', { provider: label }),
    });
    if (!mockEmail) return;
    void finish(api.oauth(provider, `mock:${mockEmail.trim()}`));
  }

  return (
    <Screen>
      {hasLocalData && !hadAccount ? <Banner text={t('auth.mergeNote')} /> : null}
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
      <Field
        label={t('auth.password')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
        textContentType={mode === 'register' ? 'newPassword' : 'password'}
        hint={mode === 'register' ? t('auth.passwordHint') : undefined}
        onSubmitEditing={submit}
        testID="auth-password"
      />
      {error ? <Banner tone="warning" text={error} /> : null}
      {mode === 'register' ? <T variant="small">{t('auth.consent')}</T> : null}
      <Button
        label={mode === 'register' ? t('auth.registerTitle') : t('auth.signInTitle')}
        onPress={submit}
        loading={busy}
        testID="auth-submit"
      />
      {mode === 'signIn' ? (
        <Button label={t('auth.forgot')} variant="ghost" onPress={() => router.push('/account/forgot')} />
      ) : null}
      {providers.length ? (
        <T variant="muted" style={{ textAlign: 'center' }}>
          {t('auth.or')}
        </T>
      ) : null}
      {providers.includes('apple') ? (
        <Button
          label={t('auth.continueWith', { provider: 'Apple' })}
          variant="secondary"
          onPress={() => platform('apple')}
        />
      ) : null}
      {providers.includes('google') ? (
        <Button
          label={t('auth.continueWith', { provider: 'Google' })}
          variant="secondary"
          onPress={() => platform('google')}
        />
      ) : null}
      <Button
        label={mode === 'register' ? t('auth.haveAccount') : t('auth.noAccount')}
        variant="ghost"
        onPress={() => router.replace(mode === 'register' ? '/account/sign-in' : '/account/register')}
      />
      <Button label={t('settings.privacy')} variant="ghost" onPress={() => router.push('/privacy')} />
    </Screen>
  );
}
