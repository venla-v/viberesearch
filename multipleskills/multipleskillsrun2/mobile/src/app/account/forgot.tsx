import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { api } from '@/api/client';
import { EMAIL_RE, errorText } from '@/components/AuthForm';
import { Button, Field, Notice, Screen, Text } from '@/components/ui';
import { t } from '@/i18n';
import { useTheme } from '@/theme';

/** FR-32 step 1: request a reset code by email. */
export default function Forgot() {
  const params = useLocalSearchParams<{ email?: string }>();
  const { c } = useTheme();
  const [email, setEmail] = useState(params.email ?? '');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!EMAIL_RE.test(email.trim())) return setError(t('auth.invalidEmail'));
    setBusy(true);
    setError(null);
    try {
      await api.forgot(email.trim());
      setSent(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Text variant="muted">{t('auth.forgotBody')}</Text>
      <Field label={t('auth.email')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" inputMode="email" testID="forgot-email" />
      {error ? <Text role="alert" style={{ color: c.danger }}>{error}</Text> : null}
      {sent ? <Notice>{t('auth.codeSent', { email: email.trim() })}</Notice> : null}
      <Button kind="primary" title={t('auth.sendCode')} onPress={submit} loading={busy} testID="forgot-submit" />
      <Button title={t('auth.haveCode')} onPress={() => router.push('/account/reset')} testID="go-reset" />
    </Screen>
  );
}
