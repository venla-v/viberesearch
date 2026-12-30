import { router } from 'expo-router';
import { useState } from 'react';
import { api } from '@/api/client';
import { errorText } from '@/components/AuthForm';
import { Button, Field, notify, Screen, Text } from '@/components/ui';
import { t } from '@/i18n';
import { useApp } from '@/store/store';
import { tokenStorage } from '@/store/tokenStorage';
import { useTheme } from '@/theme';

/** Changing the password revokes all sessions (NFR-22); this device gets a fresh one. */
export default function ChangePassword() {
  const { c } = useTheme();
  const account = useApp((s) => s.account);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!account) return;
    if (next.length < 8) return setError(t('auth.shortPassword'));
    setBusy(true);
    setError(null);
    try {
      const { token } = await api.changePassword(account.token, current, next);
      const updated = { ...account, token };
      await tokenStorage.set(JSON.stringify(updated));
      useApp.setState({ account: updated });
      notify(t('auth.passwordChanged'));
      router.back();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Field label={t('auth.currentPassword')} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
      <Field label={t('auth.newPassword')} value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" hint={t('auth.passwordHint')} />
      {error ? <Text role="alert" style={{ color: c.danger }}>{error}</Text> : null}
      <Button kind="primary" title={t('settings.changePassword')} onPress={submit} loading={busy} />
    </Screen>
  );
}
