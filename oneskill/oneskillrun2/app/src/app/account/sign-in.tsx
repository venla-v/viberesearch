import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { Banner, Button, Field, Screen, T } from '@/components/ui';
import { SocialSignIn } from '@/components/SocialSignIn';
import { signIn } from '@/sync/account';
import { errorMessage } from '@/lib/errors';
import { s } from '@/i18n';

export default function SignIn() {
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
      await signIn(email, password);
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
      <Field label={s.auth.password} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={submit} />
      {error ? <Banner tone="warning" text={error} /> : null}
      <Button title={s.auth.signInTitle} loading={busy} disabled={!email || !password} onPress={submit} />
      <Button title={s.auth.forgot} variant="ghost" onPress={() => router.push('/account/forgot')} />
      <Button title={s.auth.noAccount} variant="ghost" onPress={() => router.replace('/account/sign-up')} />
      <SocialSignIn onDone={done} onError={setError} />
    </Screen>
  );
}
