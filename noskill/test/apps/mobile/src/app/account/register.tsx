import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SocialButtons } from '../../components/SocialButtons';
import { Body, Button, Field, Screen } from '../../components/ui';
import { useApp } from '../../lib/AppContext';
import { useTheme } from '../../lib/theme';
import { useSubmit } from '../../lib/useSubmit';

export default function Register() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { api } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [consent, setConsent] = useState(false);
  const { loading, error, setError, submit } = useSubmit();

  const onSubmit = () => {
    if (password.length < 8) return setError(t('account.passwordTooShort'));
    if (password !== confirm) return setError(t('account.passwordMismatch'));
    if (!consent) return setError(t('account.consentRequired'));
    void submit(async () => {
      await api.register(email.trim(), password, consent);
      router.dismissAll();
    });
  };

  return (
    <Screen>
      <Body>{t('account.registerIntro')}</Body>
      <Field label={t('account.email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" />
      <Field label={t('account.passwordNew')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
      <Field label={t('account.passwordConfirm')} value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
      <Pressable
        onPress={() => setConsent((c) => !c)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: consent }}
        style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', minHeight: 48 }}
      >
        <View style={{ width: 28, height: 28, borderRadius: 6, borderWidth: 2, borderColor: theme.primary, backgroundColor: consent ? theme.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
          {consent ? <Text style={{ color: theme.onPrimary, fontWeight: '900' }}>✓</Text> : null}
        </View>
        <Text style={{ flex: 1, color: theme.text, fontSize: 15, lineHeight: 21 }}>{t('account.consentText')}</Text>
      </Pressable>
      <Button title={t('settings.privacySummary')} variant="ghost" onPress={() => router.push('/privacy')} />
      {error ? <Text accessibilityLiveRegion="polite" style={{ color: theme.danger, fontSize: 15 }}>{error}</Text> : null}
      <Button large title={t('account.createAccount')} loading={loading} disabled={!email || !password} onPress={onSubmit} />
      <SocialButtons />
      <Button title={t('account.haveAccount')} variant="ghost" onPress={() => router.replace('/account/sign-in')} />
    </Screen>
  );
}
