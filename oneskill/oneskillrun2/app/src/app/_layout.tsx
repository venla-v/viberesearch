import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Crypto from 'expo-crypto';
import { setIdGenerator } from '@/core/id';
import { useHydrated } from '@/state/hydration';
import { startSyncEngine } from '@/sync/syncEngine';
import { useTheme } from '@/theme';
import { s } from '@/i18n';

setIdGenerator(() => Crypto.randomUUID());

export default function RootLayout() {
  const t = useTheme();
  const hydrated = useHydrated();
  useEffect(() => (hydrated ? startSyncEngine() : undefined), [hydrated]);

  if (!hydrated) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg }}>
        <ActivityIndicator size="large" color={t.primary} accessibilityLabel="Loading" />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: t.card },
          headerTintColor: t.text,
          headerTitleStyle: { color: t.text },
          contentStyle: { backgroundColor: t.bg },
          headerBackTitle: s.common.back,
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: s.appName }} />
        <Stack.Screen name="workout" options={{ title: s.workout.title }} />
        <Stack.Screen name="template/[id]" options={{ title: s.template.title }} />
        <Stack.Screen name="pick-exercise" options={{ title: s.picker.title, presentation: 'modal' }} />
        <Stack.Screen name="session/[id]" options={{ title: s.history.workoutDetails }} />
        <Stack.Screen name="exercise/[id]" options={{ title: s.exercise.history }} />
        <Stack.Screen name="account/sign-in" options={{ title: s.auth.signInTitle }} />
        <Stack.Screen name="account/sign-up" options={{ title: s.auth.signUpTitle }} />
        <Stack.Screen name="account/forgot" options={{ title: s.auth.resetTitle }} />
        <Stack.Screen name="account/change-password" options={{ title: s.settings.changePassword }} />
        <Stack.Screen name="privacy" options={{ title: s.privacy.title }} />
      </Stack>
    </>
  );
}
