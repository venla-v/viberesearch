import { router } from 'expo-router';
import { useState } from 'react';

import { t } from '@/i18n';
import { register, requestPasswordReset, resetPassword, signIn } from '@/store/account';
import { Button, Card, Input, Screen, T } from '@/ui/components';
import { useColors } from '@/ui/theme';

type Mode = 'signin' | 'register' | 'forgot' | 'reset';

export default function Auth() {
  const c = useColors();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>, after: () => void) => {
    setBusy(true); setError(''); setInfo('');
    try { await fn(); after(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const go = (m: Mode) => { setMode(m); setError(''); setInfo(''); };

  const title = { signin: t('auth.signInTitle'), register: t('auth.registerTitle'), forgot: t('auth.forgotTitle'), reset: t('auth.forgotTitle') }[mode];

  return (
    <Screen>
      <T v="title">{title}</T>
      <Card>
        {mode !== 'reset' && (
          <Input label={t('auth.email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" inputMode="email" testID="auth-email" />
        )}
        {mode === 'reset' && <Input label={t('auth.code')} value={code} onChangeText={setCode} autoCapitalize="characters" testID="auth-code" />}
        {mode !== 'forgot' && (
          <Input label={mode === 'reset' || mode === 'register' ? t('auth.newPassword') : t('auth.password')} value={password} onChangeText={setPassword}
            secureTextEntry autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} testID="auth-password" />
        )}
        {error ? <T style={{ color: c.danger }} accessibilityLiveRegion="assertive">{error}</T> : null}
        {info ? <T accessibilityLiveRegion="polite">{info}</T> : null}

        {mode === 'signin' && <Button v="primary" disabled={busy} label={t('auth.signIn')} onPress={() => run(() => signIn(email, password), () => router.back())} testID="auth-submit" />}
        {mode === 'register' && (
          <>
            <T v="small">{t('auth.consent')}</T>
            <Button v="primary" disabled={busy} label={t('auth.register')} onPress={() => run(() => register(email, password), () => router.back())} testID="auth-submit" />
          </>
        )}
        {mode === 'forgot' && <Button v="primary" disabled={busy} label={t('auth.sendCode')} onPress={() => run(() => requestPasswordReset(email), () => { go('reset'); setInfo(t('auth.codeSent')); })} />}
        {mode === 'reset' && <Button v="primary" disabled={busy} label={t('auth.reset')} onPress={() => run(() => resetPassword(code, password), () => { go('signin'); setPassword(''); setInfo(t('auth.resetDone')); })} />}
      </Card>
      {mode === 'signin' && <Button v="ghost" label={t('auth.toRegister')} onPress={() => go('register')} />}
      {mode === 'signin' && <Button v="ghost" label={t('auth.forgot')} onPress={() => go('forgot')} />}
      {mode !== 'signin' && <Button v="ghost" label={t('auth.toSignIn')} onPress={() => go('signin')} />}
      <Button v="ghost" label={t('settings.privacy')} onPress={() => router.push('/privacy')} />
    </Screen>
  );
}
