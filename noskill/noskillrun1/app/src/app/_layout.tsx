import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { strings } from '../i18n';
import { hydrate, useStore } from '../store/store';
import { startSyncEngine } from '../store/syncEngine';
import { Body, Button, Heading, Screen } from '../ui/components';
import { useTheme } from '../ui/theme';
import { ToastHost } from '../ui/toast';

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    // NFR-35: errors are logged; plug a crash reporter in here (with consent, NFR-26).
    console.error('[ui-error]', error);
  }, [error]);
  return (
    <Screen>
      <Heading level={1}>{strings.common.error}</Heading>
      <Body muted>{error.message}</Body>
      <View style={{ height: 16 }} />
      <Button label="Try again" onPress={retry} />
    </Screen>
  );
}

// Offline reloads for the production web build (the dev server is left alone).
if (Platform.OS === 'web' && !__DEV__ && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  const register = () =>
    navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('[sw] registration failed', e));
  if (document.readyState === 'complete') void register();
  else window.addEventListener('load', () => void register());
}

export default function RootLayout() {
  const hydrated = useStore((s) => s.hydrated);
  const theme = useTheme();

  useEffect(() => {
    let stop: (() => void) | undefined;
    void hydrate().then(() => {
      stop = startSyncEngine();
    });
    return () => stop?.();
  }, []);

  if (!hydrated) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.bg }}>
        <ActivityIndicator size="large" color={theme.primary} accessibilityLabel="Loading" />
      </View>
    );
  }

  const navTheme = theme.dark ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider
      value={{
        ...navTheme,
        colors: {
          ...navTheme.colors,
          primary: theme.primary,
          background: theme.bg,
          card: theme.card,
          text: theme.text,
          border: theme.border,
        },
      }}
    >
      <Stack screenOptions={{ headerBackTitle: strings.common.back }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: strings.appName }} />
        <Stack.Screen name="workout" options={{ title: strings.workout.title }} />
        <Stack.Screen name="exercises" options={{ title: strings.picker.title }} />
        <Stack.Screen name="template/[id]" options={{ title: strings.templates.edit }} />
        <Stack.Screen name="history/[id]" options={{ title: strings.history.title }} />
        <Stack.Screen name="exercise/[id]" options={{ title: strings.exercise.progress }} />
        <Stack.Screen name="account" options={{ title: strings.auth.signIn }} />
        <Stack.Screen name="reset-password" options={{ title: strings.auth.resetTitle }} />
        <Stack.Screen name="privacy" options={{ title: strings.privacy.title }} />
      </Stack>
      <ToastHost />
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
    </ThemeProvider>
  );
}
