import * as AppleAuthentication from 'expo-apple-authentication';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, useColorScheme, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../lib/api';
import { useApp } from '../lib/AppContext';
import { reportError } from '../lib/errorReporting';
import { appleAvailable, googleAvailable, signInWithApple, signInWithGoogle, type SocialCredential } from '../lib/socialSignIn';
import { TOUCH_LARGE } from '../lib/theme';
import { Button } from './ui';

export function SocialButtons() {
  const { t } = useTranslation();
  const scheme = useColorScheme();
  const { api } = useApp();
  const [apple, setApple] = useState(false);

  useEffect(() => {
    void appleAvailable().then(setApple);
  }, []);

  async function finish(cred: SocialCredential | null) {
    if (!cred) return;
    try {
      await api.oauth(cred.provider, cred.idToken, { nonce: cred.nonce });
      router.dismissAll();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'consent_required') {
        // New account: ask for explicit consent to store training data (GDPR Art. 9).
        Alert.alert(t('account.consentTitle'), t('account.consentText'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('account.agree'), onPress: () => void api.oauth(cred.provider, cred.idToken, { nonce: cred.nonce, consent: true }).then(() => router.dismissAll()).catch(fail) },
        ]);
      } else fail(e);
    }
  }

  function fail(e: unknown) {
    reportError(e);
    Alert.alert(t('common.error'), e instanceof ApiError ? t(`errors.${e.code}`, { defaultValue: t('errors.generic') }) : t('errors.generic'));
  }

  return (
    <View style={{ gap: 10 }}>
      {apple ? (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={scheme === 'dark' ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={12}
          style={{ height: TOUCH_LARGE }}
          onPress={() => signInWithApple().then(finish, fail)}
        />
      ) : null}
      {googleAvailable() ? <Button large variant="secondary" title={t('account.continueGoogle')} onPress={() => signInWithGoogle().then(finish, fail)} /> : null}
    </View>
  );
}
