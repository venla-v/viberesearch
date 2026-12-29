import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Banner, Button, Card, Field, H2, Screen } from '../components/ui';
import { t } from '../i18n';
import { errorMessage } from '../lib/account';
import { api } from '../lib/api';

/** Opened from the reset link in the email (FR-32), or with a code pasted by hand. */
export default function ResetPassword() {
  const params = useLocalSearchParams<{ token?: string }>();
  const router = useRouter();
  const [token, setToken] = useState(params.token ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <Screen>
      <Card>
        <H2>{t('account.setNewPassword')}</H2>
        <Field label={t('account.resetCode')} value={token} onChangeText={setToken} autoCapitalize="none" autoCorrect={false} />
        <Field label={t('settings.newPassword')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" placeholder={t('account.passwordHint')} />
        {error ? <Banner kind="error">{error}</Banner> : null}
        {done ? <Banner kind="success">{t('account.resetDone')}</Banner> : null}
        {done ? (
          <Button title={t('account.signIn')} onPress={() => router.replace('/account')} />
        ) : (
          <Button
            title={t('account.setNewPassword')}
            loading={busy}
            onPress={async () => {
              setBusy(true);
              setError(null);
              try {
                await api.resetPassword(token.trim(), password);
                setDone(true);
              } catch (e) {
                setError(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          />
        )}
      </Card>
    </Screen>
  );
}
