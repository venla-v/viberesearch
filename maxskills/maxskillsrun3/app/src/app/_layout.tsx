import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { startBackgroundSync } from '@/api';
import { useTheme } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { t } from '@/i18n';
import { useStore } from '@/store';

SplashScreen.preventAutoHideAsync();

// Production web build: register the offline service worker (dev server bundles change too often to cache).
if (Platform.OS === 'web' && !__DEV__ && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('Service worker not registered', e));
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const c = useTheme();
  const ready = useSyncExternalStore(useStore.persist.onFinishHydration, useStore.persist.hasHydrated, () => false);
  const signedIn = useStore((s) => !!s.account);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  useEffect(() => (ready && signedIn ? startBackgroundSync() : undefined), [ready, signedIn]);

  if (!ready) return null;
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider value={{ ...base, colors: { ...base.colors, background: c.background, card: c.background, text: c.text, border: c.border, primary: c.accent } }}>
      <Stack screenOptions={{ headerBackTitle: t('Back') }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="workout" options={{ title: t('Workout') }} />
        <Stack.Screen name="template/[id]" options={{ title: t('Edit template') }} />
        <Stack.Screen name="session/[id]" options={{ title: t('Past workout') }} />
        <Stack.Screen name="exercise/[id]" options={{ title: t('Exercise history') }} />
        <Stack.Screen name="pick" options={{ title: t('Add exercise'), presentation: 'modal' }} />
        <Stack.Screen name="privacy" options={{ title: t('Privacy policy') }} />
      </Stack>
    </ThemeProvider>
  );
}
