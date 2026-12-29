import { router } from 'expo-router';
import React, { useState } from 'react';
import { showToast } from '../components/Dialog';
import { Button, Card, ErrorText, Field, Screen } from '../components/ui';
import { api, ApiError, NetworkError } from '../lib/api';
import { t } from '../i18n';
import { useStore } from '../state/store';

export default function ChangePassword() {
  const token = useStore((s) => s.auth.token);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/auth/change-password', { currentPassword: current, newPassword: next }, token);
      showToast(t('auth.passwordChanged'));
      router.back();
    } catch (e) {
      setError(e instanceof NetworkError ? t('auth.networkError') : e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Card>
        <Field label={t('auth.currentPassword')} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
        <Field label={t('auth.newPassword')} value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" hint={t('auth.passwordHint')} />
        {error && <ErrorText>{error}</ErrorText>}
        <Button label={t('settings.changePassword')} onPress={submit} loading={busy} />
      </Card>
    </Screen>
  );
}
