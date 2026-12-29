import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { Banner, Button, Field, Screen, T } from '@/components/ui';
import { SocialSignIn } from '@/components/SocialSignIn';
import { signUp } from '@/sync/account';
import { errorMessage } from '@/lib/errors';
import { s } from '@/i18n';

export default function SignUp() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = () => router.dismissTo('/settings');

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await signUp(email, password);
      done();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <T kind="muted">{s.auth.mergeNote}</T>
      <Field label={s.auth.email} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
      <Field
        label={`${s.auth.password} (${s.auth.passwordHint})`}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        onSubmitEditing={submit}
      />
      <T kind="small">{s.auth.consent}</T>
      <Button title={s.settings.privacy} variant="ghost" compact onPress={() => router.push('/privacy')} />
      {error ? <Banner tone="warning" text={error} /> : null}
      <Button title={s.auth.signUpTitle} loading={busy} disabled={!email || password.length < 8} onPress={submit} />
      <Button title={s.auth.haveAccount} variant="ghost" onPress={() => router.replace('/account/sign-in')} />
      <SocialSignIn onDone={done} onError={setError} />
    </Screen>
  );
}
