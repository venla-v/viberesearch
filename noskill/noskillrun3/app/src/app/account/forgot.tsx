// Forgotten password (FR-32): request a reset email.
import { router } from 'expo-router';
import { useState } from 'react';
import { api, errorCode } from '../../api/client';
import { authErrorMessage } from '../../components/AuthForm';
import { Banner, Button, Field, Screen, T } from '../../components/ui';
import { t } from '../../i18n';

export default function Forgot() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await api.forgotPassword(email.trim());
      setSent(true);
    } catch (e) {
      setError(authErrorMessage(errorCode(e)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <T>{t('auth.forgotIntro')}</T>
      <Field
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        inputMode="email"
        autoComplete="email"
        testID="forgot-email"
      />
      {error ? <Banner tone="warning" text={error} /> : null}
      {sent ? <Banner tone="success" text={t('auth.linkSent', { email: email.trim() })} /> : null}
      <Button label={t('auth.sendLink')} onPress={send} loading={busy} testID="forgot-send" />
      <Button label={t('auth.haveCode')} variant="secondary" onPress={() => router.push('/reset-password')} />
    </Screen>
  );
}
