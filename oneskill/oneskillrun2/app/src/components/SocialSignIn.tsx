import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Field, T } from './ui';
import { getProviders, signInWithProvider } from '@/sync/account';
import { fmt, s } from '@/i18n';

/**
 * Sign in with Google / Apple (NFR-20). Against a server in OAUTH_MODE=mock this is a
 * local stand-in that asks for an email; with real providers a native ID-token flow
 * (e.g. expo-auth-session / expo-apple-authentication) would supply `idToken` instead.
 */
export function SocialSignIn({ onDone, onError }: { onDone: () => void; onError: (msg: string) => void }) {
  const [providers, setProviders] = useState<{ google: false | 'mock' | 'real'; apple: false | 'mock' | 'real' } | null>(null);
  const [mockFor, setMockFor] = useState<'google' | 'apple' | null>(null);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getProviders()
      .then(setProviders)
      .catch(() => setProviders(null));
  }, []);

  if (!providers || (!providers.google && !providers.apple)) return null;

  const go = async (provider: 'google' | 'apple') => {
    if (providers[provider] === 'mock') {
      if (mockFor !== provider) return setMockFor(provider);
      setBusy(true);
      try {
        await signInWithProvider(provider, `mock:${email.trim()}`);
        onDone();
      } catch (e) {
        onError((e as Error).message);
      } finally {
        setBusy(false);
      }
    } else {
      onError('Native Google/Apple sign-in is not configured in this build. See README.');
    }
  };

  return (
    <View style={{ gap: 10 }}>
      <T kind="muted" style={{ textAlign: 'center' }}>
        {s.auth.or}
      </T>
      {providers.apple ? <Button title={s.auth.apple} icon="logo-apple" variant="secondary" onPress={() => go('apple')} /> : null}
      {providers.google ? <Button title={s.auth.google} icon="logo-google" variant="secondary" onPress={() => go('google')} /> : null}
      {mockFor ? (
        <View style={{ gap: 8 }}>
          <T kind="small">{s.auth.mockNote}</T>
          <Field
            label={fmt(s.auth.mockEmailPrompt, { provider: mockFor === 'google' ? 'Google' : 'Apple' })}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <Button title={mockFor === 'google' ? s.auth.google : s.auth.apple} loading={busy} disabled={!email.includes('@')} onPress={() => go(mockFor)} />
        </View>
      ) : null}
    </View>
  );
}
