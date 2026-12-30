import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { t } from '@/i18n';
import { useApp } from '@/store/store';
import { useAutoSync } from '@/store/useAutoSync';
import { ThemeProvider, useTheme } from '@/theme';

function Navigator() {
  const { c, scheme } = useTheme();
  useAutoSync();
  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.surface },
          headerTintColor: c.text,
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: c.bg },
          headerBackButtonDisplayMode: 'minimal',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: t('app.name') }} />
        <Stack.Screen name="workout" options={{ title: t('workout.title') }} />
        <Stack.Screen name="template/[id]" options={{ title: t('template.editTitle') }} />
        <Stack.Screen name="history/[id]" options={{ title: t('history.title') }} />
        <Stack.Screen name="history/edit/[id]" options={{ title: t('workout.editTitle') }} />
        <Stack.Screen name="exercise/[id]" options={{ title: t('exercises.title') }} />
        <Stack.Screen name="account/sign-in" options={{ title: t('auth.signInTitle') }} />
        <Stack.Screen name="account/sign-up" options={{ title: t('auth.signUpTitle') }} />
        <Stack.Screen name="account/forgot" options={{ title: t('auth.forgotTitle') }} />
        <Stack.Screen name="account/reset" options={{ title: t('auth.resetTitle') }} />
        <Stack.Screen name="account/change-password" options={{ title: t('settings.changePassword') }} />
        <Stack.Screen name="account/delete" options={{ title: t('auth.deleteTitle') }} />
        <Stack.Screen name="privacy" options={{ title: t('settings.privacy') }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const hydrated = useApp((s) => s.hydrated);
  useEffect(() => {
    useApp.getState().hydrate();
    // Offline page loads for the static web build (not in development, where Metro serves the bundle).
    if (Platform.OS === 'web' && !__DEV__ && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('[sw] registration failed', e));
    }
  }, []);
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        {hydrated ? <Navigator /> : <Loading />}
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function Loading() {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }} accessibilityLabel={t('common.loading')}>
      <ActivityIndicator color={c.text} />
    </View>
  );
}
