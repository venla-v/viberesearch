import React, { useState } from 'react';
import { Banner, Button, Field, Screen } from '@/components/ui';
import { changePassword } from '@/sync/account';
import { errorMessage } from '@/lib/errors';
import { s } from '@/i18n';

export default function ChangePassword() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'warning'; text: string } | null>(null);
  return (
    <Screen>
      <Field label={s.auth.currentPassword} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
      <Field label={`${s.auth.newPassword} (${s.auth.passwordHint})`} value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" />
      {msg ? <Banner tone={msg.tone} text={msg.text} /> : null}
      <Button
        title={s.common.save}
        loading={busy}
        disabled={next.length < 8}
        onPress={async () => {
          setBusy(true);
          try {
            await changePassword(current, next);
            setMsg({ tone: 'success', text: s.auth.passwordChanged });
            setCurrent('');
            setNext('');
          } catch (e) {
            setMsg({ tone: 'warning', text: errorMessage(e) });
          } finally {
            setBusy(false);
          }
        }}
      />
    </Screen>
  );
}
