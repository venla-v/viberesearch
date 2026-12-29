import { Stack } from 'expo-router';
import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router/react-navigation';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { Button, ErrorText } from '../components/ui';
import { DialogHost } from '../components/Dialog';
import { useTheme } from '../components/theme';
import { t } from '../i18n';
import { hydrate, useStore } from '../state/store';
import { startAutoSync } from '../state/sync';

export default function RootLayout() {
  const th = useTheme();
  const hydrated = useStore((s) => s.hydrated);
  const loadError = useStore((s) => s.loadError);
  const storageError = useStore((s) => s.storageError);

  const load = () =>
    hydrate()
      .then(startAutoSync)
      .catch((e) => console.error('Failed to load local data', e));

  useEffect(() => {
    void load();
    // Offline support for the production web build (the dev server is not cached).
    if (Platform.OS === 'web' && !__DEV__ && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('Service worker registration failed', e));
    }
  }, []);

  const navTheme = th.dark ? DarkTheme : DefaultTheme;
  const theme = {
    ...navTheme,
    colors: { ...navTheme.colors, primary: th.primary, background: th.bg, card: th.card, text: th.text, border: th.border },
  };

  return (
    <ThemeProvider value={theme}>
      <StatusBar style={th.dark ? 'light' : 'dark'} />
      {!hydrated ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: th.bg, padding: 24 }}>
          {loadError ? (
            <View style={{ maxWidth: 420, width: '100%' }}>
              <ErrorText>{t('storage.loadError', { error: loadError })}</ErrorText>
              <Button icon="refresh" label={t('storage.retry')} onPress={() => void load()} />
            </View>
          ) : (
            <ActivityIndicator size="large" color={th.primary} accessibilityLabel={t('storage.loading')} />
          )}
        </View>
      ) : (
        <Stack screenOptions={{ headerBackTitle: t('common.back') }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="workout" options={{ title: t('workout.title'), gestureEnabled: false }} />
          <Stack.Screen name="template/[id]" options={{ title: t('template.editTitle') }} />
          <Stack.Screen name="session/[id]" options={{ title: t('history.detail') }} />
          <Stack.Screen name="exercise/[id]" options={{ title: t('exercises.historyTitle') }} />
          <Stack.Screen name="account" options={{ title: t('settings.account') }} />
          <Stack.Screen name="reset-password" options={{ title: t('auth.resetTitle') }} />
          <Stack.Screen name="change-password" options={{ title: t('settings.changePassword') }} />
          <Stack.Screen name="delete-account" options={{ title: t('auth.deleteTitle') }} />
          <Stack.Screen name="privacy" options={{ title: t('privacy.title') }} />
        </Stack>
      )}
      {storageError && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: th.danger, padding: 10 }} accessibilityRole="alert">
          <Text style={{ color: th.onDanger, fontWeight: '700', textAlign: 'center' }}>{t('storage.saveError')}</Text>
        </View>
      )}
      <DialogHost />
    </ThemeProvider>
  );
}
