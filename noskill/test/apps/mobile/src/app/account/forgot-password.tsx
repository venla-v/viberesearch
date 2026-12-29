import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Body, Button, Field, Screen } from '../../components/ui';
import { useApp } from '../../lib/AppContext';
import { useSubmit } from '../../lib/useSubmit';

/** FR-32: request a code by email, then set a new password with it. */
export default function ForgotPassword() {
  const params = useLocalSearchParams<{ email?: string }>();
  const { t } = useTranslation();
  const { api } = useApp();
  const [email, setEmail] = useState(params.email ?? '');
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const { loading, error, setError, submit } = useSubmit();

  if (step === 'request') {
    return (
      <Screen>
        <Body>{t('account.forgotIntro')}</Body>
        <Field label={t('account.email')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" error={error} />
        <Button large title={t('account.sendCode')} loading={loading} disabled={!email} onPress={() => submit(async () => {
          await api.forgotPassword(email.trim());
          setStep('reset');
        })} />
        <Button title={t('account.haveCode')} variant="ghost" onPress={() => setStep('reset')} />
      </Screen>
    );
  }
  return (
    <Screen>
      <Body>{t('account.codeSent', { email })}</Body>
      <Field label={t('account.code')} value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={8} />
      <Field label={t('account.passwordNew')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" error={error} />
      <Button large title={t('account.resetPassword')} loading={loading} disabled={code.length !== 8 || !password} onPress={() => {
        if (password.length < 8) return setError(t('account.passwordTooShort'));
        void submit(async () => {
          await api.resetPassword(email.trim(), code, password);
          Alert.alert(t('account.resetDone'));
          router.replace({ pathname: '/account/sign-in' });
        });
      }} />
    </Screen>
  );
}
