import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DialogHost } from '../components/Dialog';
import { t } from '../i18n';
import { useAutoSync } from '../lib/sync';
import { useData } from '../store/data';
import { useHydrated } from '../store/hydration';
import { ThemeContext, useResolvedTheme } from '../theme';

export default function RootLayout() {
  const ready = useHydrated();
  const pref = useData((s) => s.settings.theme);
  const theme = useResolvedTheme(pref);
  useAutoSync();
  useEffect(() => {
    // Web only: cache the app so it also loads without a network (NFR-12).
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('[sw]', e));
    }
  }, []);

  const navTheme = {
    ...(theme.dark ? DarkTheme : DefaultTheme),
    colors: {
      ...(theme.dark ? DarkTheme : DefaultTheme).colors,
      background: theme.bg,
      card: theme.card,
      text: theme.text,
      border: theme.border,
      primary: theme.primary,
    },
  };

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.bg }} accessibilityLabel={t('common.loading')}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <ThemeContext.Provider value={theme}>
        <ThemeProvider value={navTheme}>
          <StatusBar style={theme.dark ? 'light' : 'dark'} />
          <Stack screenOptions={{ headerTitleStyle: { fontWeight: '700' }, headerBackButtonDisplayMode: 'minimal' }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="workout" options={{ title: t('workout.title') }} />
            <Stack.Screen name="template/[id]" options={{ title: t('templates.edit') }} />
            <Stack.Screen name="session/[id]" options={{ title: t('history.title') }} />
            <Stack.Screen name="exercise/[id]" options={{ title: t('history.exerciseHistory') }} />
            <Stack.Screen name="exercises" options={{ title: t('exercises.title') }} />
            <Stack.Screen name="account" options={{ title: t('account.title') }} />
            <Stack.Screen name="reset-password" options={{ title: t('account.forgotTitle') }} />
            <Stack.Screen name="privacy" options={{ title: t('privacy.title') }} />
          </Stack>
          <DialogHost />
        </ThemeProvider>
      </ThemeContext.Provider>
    </SafeAreaProvider>
  );
}
