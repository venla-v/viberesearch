import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { prompt } from '../components/Dialog';
import { Banner, Body, Button, Card, Field, H2, Muted, Screen } from '../components/ui';
import { t } from '../i18n';
import { errorMessage, signedIn } from '../lib/account';
import { api } from '../lib/api';
import { goBack } from '../lib/nav';
import { useData } from '../store/data';

type Mode = 'signIn' | 'signUp' | 'forgot';

export default function AccountScreen() {
  const router = useRouter();
  const expiredEmail = useData((s) => (s.auth?.expired ? s.auth.user.email : ''));
  const [mode, setMode] = useState<Mode>(expiredEmail ? 'signIn' : 'signUp');
  const [email, setEmail] = useState(expiredEmail);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mock, setMock] = useState(false);

  useEffect(() => {
    api.providers().then((p) => setMock(p.mock), () => setMock(false));
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = () =>
    run(async () => {
      if (mode === 'forgot') {
        await api.forgotPassword(email.trim());
        setInfo(t('account.linkSent'));
        return;
      }
      const res = mode === 'signUp' ? await api.register(email.trim(), password) : await api.login(email.trim(), password);
      await signedIn(res);
      goBack(router, '/settings');
    });

  const provider = (p: 'google' | 'apple') =>
    run(async () => {
      const e = await prompt(t(`account.${p}`), t('account.mockEmailPrompt', { provider: p === 'google' ? 'Google' : 'Apple' }), email);
      if (!e) return;
      await signedIn(await api.mockProvider(p, e.trim()));
      goBack(router, '/settings');
    });

  const title = mode === 'signUp' ? t('account.signUp') : mode === 'signIn' ? t('account.signIn') : t('account.forgotTitle');

  return (
    <Screen>
      <Muted>{t('account.intro')}</Muted>
      <Card>
        <H2>{title}</H2>
        {mode === 'forgot' ? <Body>{t('account.forgotIntro')}</Body> : null}
        <Field label={t('account.email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" inputMode="email" testID="email" />
        {mode !== 'forgot' ? (
          <Field
            label={t('account.password')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'}
            placeholder={mode === 'signUp' ? t('account.passwordHint') : undefined}
            onSubmitEditing={submit}
            testID="password"
          />
        ) : null}
        {mode === 'signUp' ? <Muted>{t('account.consent')}</Muted> : null}
        {error ? <Banner kind="error">{error}</Banner> : null}
        {info ? <Banner kind="success">{info}</Banner> : null}
        <Button title={mode === 'forgot' ? t('account.sendLink') : title} onPress={submit} loading={busy} testID="account-submit" />
        {mode === 'forgot' ? <Button kind="ghost" title={t('account.haveCode')} onPress={() => router.push('/reset-password')} /> : null}
        {mode !== 'signUp' ? <Button kind="ghost" title={t('account.noAccount')} onPress={() => setMode('signUp')} /> : null}
        {mode !== 'signIn' ? <Button kind="ghost" title={t('account.haveAccount')} onPress={() => setMode('signIn')} /> : null}
        {mode === 'signIn' ? <Button kind="ghost" title={t('account.forgot')} onPress={() => setMode('forgot')} /> : null}
      </Card>
      {mock ? (
        <Card>
          <Muted>{t('account.or')}</Muted>
          <Button kind="secondary" icon="logo-google" title={t('account.google')} onPress={() => provider('google')} />
          <Button kind="secondary" icon="logo-apple" title={t('account.apple')} onPress={() => provider('apple')} />
          <Muted>{t('account.mockNote')}</Muted>
        </Card>
      ) : null}
      <Button kind="ghost" title={t('settings.privacy')} onPress={() => router.push('/privacy')} />
    </Screen>
  );
}
