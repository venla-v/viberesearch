import '../i18n';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppProvider } from '../lib/AppContext';
import { useTheme } from '../lib/theme';

function Loading() {
  const t = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg }}>
      <ActivityIndicator size="large" color={t.primary} />
    </View>
  );
}

export default function RootLayout() {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <AppProvider fallback={<Loading />}>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: theme.card },
            headerTintColor: theme.text,
            contentStyle: { backgroundColor: theme.bg },
            headerBackButtonDisplayMode: 'minimal',
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: t('tabs.workout') }} />
          <Stack.Screen name="workout/[id]" options={{ title: t('workout.title') }} />
          <Stack.Screen name="template/[id]" options={{ title: t('template.title') }} />
          <Stack.Screen name="exercise-picker" options={{ presentation: 'modal', title: t('picker.title') }} />
          <Stack.Screen name="exercise/[id]" options={{ title: t('exercise.title') }} />
          <Stack.Screen name="bodyweight" options={{ title: t('bodyweight.title') }} />
          <Stack.Screen name="privacy" options={{ title: t('privacy.title') }} />
          <Stack.Screen name="account/sign-in" options={{ title: t('account.signInTitle') }} />
          <Stack.Screen name="account/register" options={{ title: t('account.registerTitle') }} />
          <Stack.Screen name="account/forgot-password" options={{ title: t('account.forgotTitle') }} />
          <Stack.Screen name="account/change-password" options={{ title: t('account.changePasswordTitle') }} />
        </Stack>
      </AppProvider>
    </SafeAreaProvider>
  );
}
