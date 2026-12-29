import { router } from 'expo-router';
import React, { useState } from 'react';
import { confirmDestructive, showToast } from '../components/Dialog';
import { Button, Card, ErrorText, Field, H2, P, Screen } from '../components/ui';
import { api, ApiError, NetworkError } from '../lib/api';
import { t } from '../i18n';
import { clearLocalData, useStore } from '../state/store';

/** Deletes the account and all associated data (FR-35, NFR-24). */
export default function DeleteAccount() {
  const auth = useStore((s) => s.auth);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!(await confirmDestructive(t('auth.deleteTitle'), t('auth.deleteInfo'), t('auth.deleteConfirm')))) return;
    setBusy(true);
    setError(null);
    try {
      await api('DELETE', '/account', { confirm: true, password }, auth.token);
      clearLocalData();
      showToast(t('auth.deleted'));
      router.replace('/settings');
    } catch (e) {
      setError(e instanceof NetworkError ? t('auth.networkError') : e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Card>
        <H2>{t('auth.deleteTitle')}</H2>
        <P style={{ marginBottom: 12 }}>{t('auth.deleteInfo')}</P>
        {auth.provider === 'password' && (
          <Field label={t('auth.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" testID="delete-password" />
        )}
        {error && <ErrorText>{error}</ErrorText>}
        <Button variant="danger" icon="trash" label={t('auth.deleteConfirm')} onPress={submit} loading={busy} disabled={!auth.token} testID="delete-account" />
      </Card>
    </Screen>
  );
}
