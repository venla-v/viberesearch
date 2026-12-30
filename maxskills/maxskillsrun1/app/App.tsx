import React, { useEffect } from 'react';
import { ActivityIndicator, Platform, Text, useColorScheme, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getState, loadState, subscribe, useLoaded } from './src/store';
import { syncNow } from './src/api';
import { useTheme } from './src/theme';
import { t } from './src/i18n';
import { ActiveWorkoutScreen, HomeScreen, TemplateScreen } from './src/screens/Workout';
import { ExerciseHistoryScreen, HistoryScreen, SessionScreen } from './src/screens/History';
import { StatsScreen } from './src/screens/Stats';
import { PrivacyScreen, SettingsScreen } from './src/screens/Settings';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const icon = (glyph: string) => () => <Text aria-hidden style={{ fontSize: 20 }}>{glyph}</Text>;

function Tabs() {
  return (
    <Tab.Navigator screenOptions={{ tabBarLabelStyle: { fontSize: 13 }, tabBarStyle: { minHeight: 60 } }}>
      <Tab.Screen name="WorkoutTab" component={HomeScreen} options={{ title: t.tabs.workout, tabBarIcon: icon('🏋') }} />
      <Tab.Screen name="HistoryTab" component={HistoryScreen} options={{ title: t.tabs.history, tabBarIcon: icon('📅') }} />
      <Tab.Screen name="StatsTab" component={StatsScreen} options={{ title: t.tabs.stats, tabBarIcon: icon('📈') }} />
      <Tab.Screen name="SettingsTab" component={SettingsScreen} options={{ title: t.tabs.settings, tabBarIcon: icon('⚙') }} />
    </Tab.Navigator>
  );
}

/** NFR-12: background sync when signed in — on start, shortly after local changes, every minute, and on reconnect. */
function useAutoSync() {
  useEffect(() => {
    const quiet = () => syncNow().catch(() => undefined);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastData = getState().data;
    const unsub = subscribe(() => {
      if (getState().data === lastData) return;
      lastData = getState().data;
      clearTimeout(timer);
      timer = setTimeout(quiet, 3000);
    });
    const interval = setInterval(quiet, 60000);
    if (Platform.OS === 'web') window.addEventListener('online', quiet);
    quiet();
    return () => {
      unsub(); clearInterval(interval); clearTimeout(timer);
      if (Platform.OS === 'web') window.removeEventListener('online', quiet);
    };
  }, []);
}

export default function App() {
  const loaded = useLoaded();
  const scheme = useColorScheme();
  const th = useTheme();
  useEffect(() => { loadState(); }, []);
  useAutoSync();

  if (!loaded) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: th.bg }}><ActivityIndicator /></View>;
  }
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return (
    <SafeAreaProvider>
      <NavigationContainer theme={{ ...base, colors: { ...base.colors, primary: th.primary, background: th.bg, card: th.card, text: th.text, border: th.border } }}>
        <Stack.Navigator>
          <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false, title: t.common.back }} />
          <Stack.Screen name="Template" component={TemplateScreen as any} options={{ title: t.template.title }} />
          <Stack.Screen name="Active" component={ActiveWorkoutScreen} options={{ title: t.workout.title }} />
          <Stack.Screen name="Session" component={SessionScreen as any} options={{ title: t.history.title }} />
          <Stack.Screen name="ExerciseHistory" component={ExerciseHistoryScreen as any} options={{ title: t.history.exerciseHistory }} />
          <Stack.Screen name="Privacy" component={PrivacyScreen} options={{ title: t.settings.privacy }} />
        </Stack.Navigator>
      </NavigationContainer>
      <StatusBar style="auto" />
    </SafeAreaProvider>
  );
}
