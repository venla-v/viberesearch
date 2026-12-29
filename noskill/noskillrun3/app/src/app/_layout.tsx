import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider as NavThemeProvider,
  type ErrorBoundaryProps,
} from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DialogProvider } from '../components/Dialog';
import { Button, T } from '../components/ui';
import { t } from '../i18n';
import { registerServiceWorker } from '../platform/serviceWorker';
import { isLoaded, loadState, subscribe, useAppState } from '../store/store';
import { startAutoSync } from '../store/sync';
import { ThemeProvider, useTheme } from '../theme/theme';

registerServiceWorker();

// Deep links and reloads on stack screens keep the tabs underneath, so there is always a way back.
export const unstable_settings = { initialRouteName: '(tabs)' };

let loading: Promise<void> | null = null;
function ensureLoaded() {
  loading ??= loadState().then(startAutoSync);
  return loading;
}

function useLoaded(): boolean {
  const [ready, setReady] = useState(isLoaded());
  useEffect(() => {
    void ensureLoaded();
    return subscribe(() => setReady(isLoaded()));
  }, []);
  return ready;
}

function Navigator() {
  const c = useTheme();
  const navTheme = useMemo(() => {
    const base = c.dark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: c.primary,
        background: c.background,
        card: c.surface,
        text: c.text,
        border: c.border,
      },
    };
  }, [c]);
  return (
    <NavThemeProvider value={navTheme}>
      <StatusBar style={c.dark ? 'light' : 'dark'} />
      <DialogProvider>
        <Stack screenOptions={{ headerTitleStyle: { fontWeight: '700' }, headerBackButtonDisplayMode: 'minimal' }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: t('appName') }} />
          <Stack.Screen name="workout" options={{ title: t('workout.title'), gestureEnabled: false }} />
          <Stack.Screen name="exercises" options={{ title: t('exercises.pickTitle') }} />
          <Stack.Screen name="exercise-new" options={{ title: t('exercises.customTitle'), presentation: 'modal' }} />
          <Stack.Screen name="exercise/[id]" options={{ title: t('history.exerciseHistory') }} />
          <Stack.Screen name="template/[id]" options={{ title: t('templates.editTitle') }} />
          <Stack.Screen name="past/[id]" options={{ title: t('history.title') }} />
          <Stack.Screen name="account/sign-in" options={{ title: t('auth.signInTitle') }} />
          <Stack.Screen name="account/register" options={{ title: t('auth.registerTitle') }} />
          <Stack.Screen name="account/forgot" options={{ title: t('auth.forgotTitle') }} />
          <Stack.Screen name="reset-password" options={{ title: t('auth.resetTitle') }} />
          <Stack.Screen name="privacy" options={{ title: t('privacy.title') }} />
        </Stack>
      </DialogProvider>
    </NavThemeProvider>
  );
}

function Themed() {
  const pref = useAppState((d) => d.settings.theme);
  return (
    <ThemeProvider preference={pref}>
      <Navigator />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  const ready = useLoaded();
  return (
    <SafeAreaProvider>
      {ready ? (
        <Themed />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" accessibilityLabel={t('common.loading')} />
        </View>
      )}
    </SafeAreaProvider>
  );
}

/** Catches render errors (NFR-35): logs them and offers a reload. Data is already saved. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    console.error('[ui-error]', error);
  }, [error]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
      <T variant="title">{t('errors.title')}</T>
      <T>{t('errors.message')}</T>
      <T variant="small">{error.message}</T>
      <Button label={t('errors.restart')} onPress={retry} />
    </View>
  );
}
