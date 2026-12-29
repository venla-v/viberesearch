// Choose a new password using the code/link from the reset email (FR-32).
// Opened from the email link: /reset-password?token=...
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { api, errorCode } from '../api/client';
import { authErrorMessage } from '../components/AuthForm';
import { Banner, Button, Field, Screen } from '../components/ui';
import { t } from '../i18n';

export default function ResetPassword() {
  const params = useLocalSearchParams<{ token?: string }>();
  const [token, setToken] = useState(params.token ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api.resetPassword(token.trim(), password);
      setDone(true);
    } catch (e) {
      setError(authErrorMessage(errorCode(e)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Field
        label={t('auth.resetCode')}
        value={token}
        onChangeText={setToken}
        autoCapitalize="none"
        autoCorrect={false}
        testID="reset-token"
      />
      <Field
        label={t('auth.newPassword')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        hint={t('auth.passwordHint')}
        testID="reset-password"
      />
      {error ? <Banner tone="warning" text={error} /> : null}
      {done ? (
        <>
          <Banner tone="success" text={t('auth.resetDone')} />
          <Button label={t('auth.signInTitle')} onPress={() => router.replace('/account/sign-in')} />
        </>
      ) : (
        <Button label={t('common.save')} onPress={submit} loading={busy} testID="reset-submit" />
      )}
    </Screen>
  );
}
