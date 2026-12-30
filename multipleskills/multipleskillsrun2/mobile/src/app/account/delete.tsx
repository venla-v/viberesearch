import { router } from 'expo-router';
import { useState } from 'react';
import { api } from '@/api/client';
import { errorText } from '@/components/AuthForm';
import { Button, confirm, Field, notify, Screen, Text } from '@/components/ui';
import { t } from '@/i18n';
import { useApp } from '@/store/store';
import { useTheme } from '@/theme';

/** FR-35, TR-9: delete the account and all its data on the server and on this device. */
export default function DeleteAccount() {
  const { c } = useTheme();
  const account = useApp((s) => s.account);
  const forgetLocalData = useApp((s) => s.forgetLocalData);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!account) return;
    if (!(await confirm(t('auth.deleteConfirmTitle'), t('auth.deleteConfirmBody'), t('common.delete')))) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteAccount(account.token, password);
      await forgetLocalData();
      notify(t('auth.deleteDone'));
      router.dismissTo('/settings');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Text>{t('auth.deleteBody')}</Text>
      {account?.user.hasPassword ? (
        <Field label={t('auth.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" testID="delete-password" />
      ) : null}
      {error ? <Text role="alert" style={{ color: c.danger }}>{error}</Text> : null}
      <Button kind="danger" icon="trash" title={t('auth.deleteConfirm')} onPress={submit} loading={busy} testID="delete-account-submit" />
    </Screen>
  );
}
