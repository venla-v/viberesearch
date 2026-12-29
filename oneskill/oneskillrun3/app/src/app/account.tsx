import { HomeFallback } from '../components/HomeFallback';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useDialogs } from '../components/Dialogs';
import { Banner, Button, Card, Field, Screen, Txt } from '../components/ui';
import { t } from '../i18n';
import { api, ApiError } from '../state/api';
import { useStore } from '../state/store';
import { changePassword, register, resetPassword, signIn } from '../state/syncService';

type Mode = 'signin' | 'register' | 'forgot' | 'reset' | 'change';

/** FR-31, FR-32: optional account — sign in, create account, reset or change password. */
export default function Account() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const account = useStore((s) => s.account);
  const [mode, setMode] = useState<Mode>(params.mode === 'change' ? 'change' : 'signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [current, setCurrent] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const { toast } = useDialogs();

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiError && e.status === 0 ? t('auth.offline') : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const finish = () => (router.canGoBack() ? router.back() : router.replace('/settings'));

  const title = { signin: t('auth.signInTitle'), register: t('auth.registerTitle'), forgot: t('auth.forgotTitle'), reset: t('auth.forgotTitle'), change: t('settings.changePassword') }[mode];

  if (account && mode !== 'change') {
    return (
      <Screen>
      <HomeFallback to={'/settings'} />
        <Txt>{t('settings.signedInAs', { email: account.email })}</Txt>
        <Button title={t('common.done')} onPress={finish} style={{ marginTop: 12 }} />
      </Screen>
    );
  }

  const go = (m: Mode) => {
    setMode(m);
    setError(null);
    setInfo(null);
  };

  return (
    <Screen>
      <HomeFallback to={'/settings'} />
      <Stack.Screen options={{ title }} />
      <Txt variant="title">{title}</Txt>
      {error ? <Banner>{error}</Banner> : null}
      {info ? <Banner tone="info">{info}</Banner> : null}
      <Card>
        {mode !== 'change' ? (
          <Field
            label={t('auth.email')}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            inputMode="email"
            textContentType="emailAddress"
            editable={mode !== 'reset'}
          />
        ) : (
          <Field label={t('auth.currentPassword')} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
        )}

        {mode === 'reset' ? <Field label={t('auth.code')} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} /> : null}

        {mode !== 'forgot' ? (
          <Field
            label={mode === 'reset' || mode === 'change' ? t('auth.newPassword') : t('auth.password')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            hint={mode === 'signin' ? undefined : t('auth.passwordHint')}
          />
        ) : null}

        {mode === 'register' ? (
          <View style={{ marginBottom: 10 }}>
            <Txt variant="small">{t('auth.privacyConsent')}</Txt>
            <Button title={t('auth.readPrivacy')} variant="ghost" compact onPress={() => router.push('/privacy')} />
          </View>
        ) : null}
        {mode === 'signin' || mode === 'register' ? <Txt variant="small" style={{ marginBottom: 10 }}>{t('auth.mergeNote')}</Txt> : null}

        {mode === 'signin' ? <Button title={t('auth.signIn')} disabled={busy} onPress={() => run(async () => { await signIn(email, password); finish(); })} /> : null}
        {mode === 'register' ? <Button title={t('auth.register')} disabled={busy} onPress={() => run(async () => { await register(email, password); finish(); })} /> : null}
        {mode === 'forgot' ? (
          <Button
            title={t('auth.sendCode')}
            disabled={busy || !email.trim()}
            onPress={() =>
              run(async () => {
                await api.forgot(email);
                setInfo(t('auth.codeSent', { email }));
                setMode('reset');
              })
            }
          />
        ) : null}
        {mode === 'reset' ? <Button title={t('auth.resetPassword')} disabled={busy} onPress={() => run(async () => { await resetPassword(email, code, password); finish(); })} /> : null}
        {mode === 'change' ? (
          <Button
            title={t('settings.changePassword')}
            disabled={busy}
            onPress={() =>
              run(async () => {
                await changePassword(current, password);
                toast(t('auth.passwordChanged'));
                finish();
              })
            }
          />
        ) : null}
      </Card>

      {mode === 'signin' ? (
        <>
          <Button title={t('auth.noAccount')} variant="ghost" onPress={() => go('register')} />
          <Button title={t('auth.forgot')} variant="ghost" onPress={() => go('forgot')} />
        </>
      ) : null}
      {mode === 'register' || mode === 'forgot' || mode === 'reset' ? <Button title={t('auth.backToSignIn')} variant="ghost" onPress={() => go('signin')} /> : null}
      <Txt variant="small" style={{ marginTop: 12 }}>{t('auth.socialNote')}</Txt>
    </Screen>
  );
}
