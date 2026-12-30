import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { api, ApiError } from '@/api/client';
import { t } from '@/i18n';
import { useApp } from '@/store/store';
import { radius, space, useTheme } from '@/theme';
import { Icon } from './Icon';
import { Button, Field, Notice, Row, Text } from './ui';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const errorText = (e: unknown) =>
  e instanceof ApiError && e.status === 0 ? t('auth.offline') : e instanceof Error ? e.message : String(e);

export function Checkbox({ checked, onChange, label, testID }: { checked: boolean; onChange: (v: boolean) => void; label: string; testID?: string }) {
  const { c } = useTheme();
  return (
    <Pressable role="checkbox" accessibilityState={{ checked }} accessibilityLabel={label} onPress={() => onChange(!checked)} testID={testID} style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start', minHeight: 44 }}>
      <View style={{ width: 26, height: 26, borderRadius: radius.sm / 2, borderWidth: 2, borderColor: checked ? c.accent : c.textMuted, backgroundColor: checked ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {checked ? <Icon name="check" color={c.onAccent} size={18} /> : null}
      </View>
      <Text style={{ flex: 1 }}>{label}</Text>
    </Pressable>
  );
}

/** Sign in or create an account. On success the local data is linked to the account and synced. */
export function AuthForm({ mode, initialEmail = '' }: { mode: 'sign-in' | 'sign-up'; initialEmail?: string }) {
  const { c } = useTheme();
  const signedIn = useApp((s) => s.signedIn);
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mockOAuth, setMockOAuth] = useState(false);

  useEffect(() => {
    api.health().then((h) => setMockOAuth(h.mockOAuth)).catch(() => setMockOAuth(false));
  }, []);

  async function run(fn: () => Promise<{ token: string; user: Parameters<typeof signedIn>[1] }>) {
    setBusy(true);
    setError(null);
    try {
      const res = await fn();
      await signedIn(res.token, res.user);
      router.dismissTo('/settings');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function submit() {
    const e = email.trim();
    if (!EMAIL_RE.test(e)) return setError(t('auth.invalidEmail'));
    if (mode === 'sign-up') {
      if (password.length < 8) return setError(t('auth.shortPassword'));
      if (!consent) return setError(t('auth.consentNeeded'));
      return run(() => api.register(e, password));
    }
    return run(() => api.login(e, password));
  }

  function platform(provider: 'google' | 'apple') {
    const e = email.trim();
    if (!EMAIL_RE.test(e)) return setError(t('auth.invalidEmail'));
    if (mode === 'sign-up' && !consent) return setError(t('auth.consentNeeded'));
    return run(() => api.oauth(provider, `mock:${e}`));
  }

  return (
    <View style={{ gap: space.lg }}>
      <Text variant="muted">{t('auth.why')}</Text>
      <Field label={t('auth.email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" inputMode="email" testID="auth-email" />
      <Field
        label={t('auth.password')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
        hint={mode === 'sign-up' ? t('auth.passwordHint') : undefined}
        onSubmitEditing={submit}
        testID="auth-password"
      />
      {mode === 'sign-up' ? (
        <View style={{ gap: space.xs }}>
          <Checkbox checked={consent} onChange={setConsent} label={t('auth.consent')} testID="auth-consent" />
          <Text variant="label" role="link" onPress={() => router.push('/privacy')} style={{ textDecorationLine: 'underline', marginLeft: 38 }}>{t('auth.consentLink')}</Text>
        </View>
      ) : null}
      {error ? <Text role="alert" style={{ color: c.danger }} testID="auth-error">{error}</Text> : null}
      <Button kind="primary" title={mode === 'sign-up' ? t('auth.submitSignUp') : t('auth.submitSignIn')} onPress={submit} loading={busy} testID="auth-submit" />
      {mode === 'sign-in' ? (
        <Button kind="ghost" title={t('auth.forgot')} onPress={() => router.push({ pathname: '/account/forgot', params: { email } })} testID="go-forgot" />
      ) : null}
      <Button kind="ghost" title={mode === 'sign-in' ? t('auth.noAccount') : t('auth.haveAccount')} onPress={() => router.replace(mode === 'sign-in' ? '/account/sign-up' : '/account/sign-in')} />
      {mockOAuth ? (
        <View style={{ gap: space.sm }}>
          <Row style={{ justifyContent: 'center' }}><Text variant="small">{t('auth.or')}</Text></Row>
          <Button title={t('auth.google')} onPress={() => platform('google')} disabled={busy} testID="auth-google" />
          <Button title={t('auth.apple')} onPress={() => platform('apple')} disabled={busy} testID="auth-apple" />
          <Notice>{t('auth.mockNote')}</Notice>
        </View>
      ) : null}
    </View>
  );
}
