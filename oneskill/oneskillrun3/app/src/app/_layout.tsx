import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { DialogProvider } from '../components/Dialogs';
import { t } from '../i18n';
import { hydrate, useStore } from '../state/store';
import { startAutoSync } from '../state/syncService';
import { useTheme } from '../theme';

export default function RootLayout() {
  const hydrated = useStore((s) => s.hydrated);
  const th = useTheme();
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    hydrate()
      .then(startAutoSync)
      .catch((e: Error) => setError(e));
  }, []);

  if (error) throw error;
  if (!hydrated) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: th.bg }}>
        <ActivityIndicator accessibilityLabel={t('common.loading')} color={th.primary} />
      </View>
    );
  }

  const header = {
    headerStyle: { backgroundColor: th.card },
    headerTintColor: th.primary,
    headerTitleStyle: { color: th.text },
    contentStyle: { backgroundColor: th.bg },
  };

  return (
    <DialogProvider>
      <StatusBar style={th.dark ? 'light' : 'dark'} />
      <Stack screenOptions={header}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: t('app.name') }} />
        <Stack.Screen name="workout" options={{ title: t('workout.title') }} />
        <Stack.Screen name="template/[id]" options={{ title: t('template.title') }} />
        <Stack.Screen name="history/[id]" options={{ title: t('history.editTitle') }} />
        <Stack.Screen name="exercise/[id]" options={{ title: t('exercises.history') }} />
        <Stack.Screen name="account" options={{ title: t('settings.account') }} />
        <Stack.Screen name="privacy" options={{ title: t('privacy.title') }} />
      </Stack>
    </DialogProvider>
  );
}

export { ErrorBoundary } from 'expo-router';
