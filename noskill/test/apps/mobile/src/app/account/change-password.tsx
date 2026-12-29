import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Body, Button, Field, Screen } from '../../components/ui';
import { useApp } from '../../lib/AppContext';
import { useSubmit } from '../../lib/useSubmit';

export default function ChangePassword() {
  const { t } = useTranslation();
  const { api } = useApp();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const { loading, error, setError, submit } = useSubmit();
  return (
    <Screen>
      <Body>{t('account.changePasswordIntro')}</Body>
      <Field label={t('account.passwordCurrent')} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
      <Field label={t('account.passwordNew')} value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" error={error} />
      <Button large title={t('common.save')} loading={loading} disabled={!current || !next} onPress={() => {
        if (next.length < 8) return setError(t('account.passwordTooShort'));
        void submit(async () => {
          await api.changePassword(current, next);
          Alert.alert(t('account.passwordChanged'));
          router.back();
        });
      }} />
    </Screen>
  );
}
