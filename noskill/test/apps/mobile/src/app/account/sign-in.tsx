import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SocialButtons } from '../../components/SocialButtons';
import { Body, Button, Field, Screen } from '../../components/ui';
import { useApp } from '../../lib/AppContext';
import { useSubmit } from '../../lib/useSubmit';

export default function SignIn() {
  const { t } = useTranslation();
  const { api } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { loading, error, submit } = useSubmit();

  return (
    <Screen>
      <Body>{t('account.signInIntro')}</Body>
      <SocialButtons />
      <Field label={t('account.email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" />
      <Field label={t('account.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" error={error} />
      <Button large title={t('account.signIn')} loading={loading} disabled={!email || !password} onPress={() => submit(async () => {
        await api.login(email.trim(), password);
        router.dismissAll();
      })} />
      <Button title={t('account.forgot')} variant="ghost" onPress={() => router.push({ pathname: '/account/forgot-password', params: { email } })} />
      <Button title={t('account.noAccount')} variant="ghost" onPress={() => router.replace('/account/register')} />
    </Screen>
  );
}
