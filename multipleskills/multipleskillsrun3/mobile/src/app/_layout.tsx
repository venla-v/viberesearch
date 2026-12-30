import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, useColorScheme, View } from 'react-native';

import { t } from '@/i18n';
import { startAutoSync } from '@/store/account';
import { loadState, useStore } from '@/store/store';
import { useColors } from '@/ui/theme';

export default function RootLayout() {
  const scheme = useColorScheme();
  const c = useColors();
  const loaded = useStore((s) => s.loaded);

  useEffect(() => {
    let stop: (() => void) | undefined;
    loadState().then(() => { stop = startAutoSync(); });
    if (Platform.OS === 'web' && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    return () => stop?.();
  }, []);

  if (!loaded) {
    return <View style={{ flex: 1, justifyContent: 'center', backgroundColor: c.bg }}><ActivityIndicator /></View>;
  }
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider value={{ ...base, colors: { ...base.colors, primary: c.primary, background: c.bg, card: c.card, text: c.text, border: c.border } }}>
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: t('app.name') }} />
        <Stack.Screen name="workout" options={{ title: t('workout.title') }} />
        <Stack.Screen name="pick-exercise" options={{ title: t('picker.title'), presentation: 'modal' }} />
        <Stack.Screen name="template/[id]" options={{ title: t('templates.edit') }} />
        <Stack.Screen name="history/[id]" options={{ title: t('tab.history') }} />
        <Stack.Screen name="exercise/[id]" options={{ title: t('history.exerciseTitle') }} />
        <Stack.Screen name="auth" options={{ title: t('settings.account') }} />
        <Stack.Screen name="privacy" options={{ title: t('settings.privacy') }} />
      </Stack>
    </ThemeProvider>
  );
}
