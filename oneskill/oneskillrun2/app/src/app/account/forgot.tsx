import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { Banner, Button, Field, Screen, T } from '@/components/ui';
import { requestPasswordReset, resetPassword } from '@/sync/account';
import { errorMessage } from '@/lib/errors';
import { fmt, s } from '@/i18n';

/** FR-32: request a reset code by email, then set a new password with it. */
export default function Forgot() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wrap = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <T kind="muted">{s.auth.resetIntro}</T>
      <Field label={s.auth.email} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" editable={!sent} />
      {!sent ? (
        <Button
          title={s.auth.sendCode}
          loading={busy}
          disabled={!email.includes('@')}
          onPress={() =>
            wrap(async () => {
              await requestPasswordReset(email);
              setSent(true);
            })
          }
        />
      ) : (
        <>
          <Banner tone="success" text={fmt(s.auth.codeSent, { email })} />
          <Field label={s.auth.code} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} autoComplete="one-time-code" />
          <Field label={`${s.auth.newPassword} (${s.auth.passwordHint})`} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
          <Button
            title={s.auth.setPassword}
            loading={busy}
            disabled={!code || password.length < 8}
            onPress={() =>
              wrap(async () => {
                await resetPassword(email, code, password);
                router.dismissTo('/settings');
              })
            }
          />
        </>
      )}
      {error ? <Banner tone="warning" text={error} /> : null}
    </Screen>
  );
}
