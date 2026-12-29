import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { api } from '../api/client';
import { strings } from '../i18n';
import { Button, Card, Field, Heading, Notice, Screen } from '../ui/components';

const s = strings.auth;

/** FR-32: opened from the reset email link (?token=…) or by pasting the code. */
export default function ResetPassword() {
  const params = useLocalSearchParams<{ token?: string }>();
  const [token, setToken] = useState(params.token ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.resetPassword(token.trim(), password);
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Heading level={1}>{s.resetTitle}</Heading>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {done ? (
        <>
          <Notice>{s.resetDone}</Notice>
          <Button label={s.signIn} onPress={() => router.replace('/account')} />
        </>
      ) : (
        <Card>
          <Field label={s.resetCode} value={token} onChangeText={setToken} autoCapitalize="none" autoCorrect={false} />
          <Field
            testID="reset-password"
            label={strings.settings.newPassword}
            hint={s.passwordHint}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            onSubmitEditing={submit}
          />
          <Button label={strings.common.save} loading={busy} onPress={submit} disabled={!token.trim() || password.length < 8} />
        </Card>
      )}
    </Screen>
  );
}
