import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { api } from '@/api/client';
import { errorText } from '@/components/AuthForm';
import { Button, Field, notify, Screen, Text } from '@/components/ui';
import { t } from '@/i18n';
import { useTheme } from '@/theme';

/** FR-32 step 2: set a new password with the emailed code. Every session is revoked. */
export default function Reset() {
  const params = useLocalSearchParams<{ token?: string }>();
  const { c } = useTheme();
  const [code, setCode] = useState(params.token ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (password.length < 8) return setError(t('auth.shortPassword'));
    setBusy(true);
    setError(null);
    try {
      await api.reset(code.trim(), password);
      notify(t('auth.resetDone'));
      router.replace('/account/sign-in');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Field label={t('auth.code')} value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} testID="reset-code" />
      <Field label={t('auth.newPassword')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" hint={t('auth.passwordHint')} testID="reset-password" />
      {error ? <Text role="alert" style={{ color: c.danger }}>{error}</Text> : null}
      <Button kind="primary" title={t('auth.setPassword')} onPress={submit} loading={busy} testID="reset-submit" />
    </Screen>
  );
}
