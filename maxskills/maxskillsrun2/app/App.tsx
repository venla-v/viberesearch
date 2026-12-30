import React, { useEffect, useState } from 'react';
import { BackHandler, Platform, Pressable, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StoreProvider } from './src/store';
import { NavCtx, Route, Tab } from './src/nav';
import { useTheme } from './src/theme';
import { t } from './src/i18n';
import { WorkoutHome, TemplateEditor } from './src/screens/Workout';
import { ActiveWorkoutScreen, EditSessionScreen } from './src/screens/ActiveWorkout';
import { HistoryScreen, SessionScreen, ExerciseHistoryScreen } from './src/screens/History';
import { LibraryScreen } from './src/screens/Exercises';
import { StatsScreen } from './src/screens/Stats';
import { SettingsScreen } from './src/screens/Settings';

const TABS: { tab: Tab; icon: string }[] = [
  { tab: 'workout', icon: '🏋️' }, { tab: 'history', icon: '🗓️' }, { tab: 'stats', icon: '📈' },
  { tab: 'library', icon: '📚' }, { tab: 'settings', icon: '⚙️' },
];

function renderRoute(r: Route) {
  switch (r.name) {
    case 'active': return <ActiveWorkoutScreen />;
    case 'template': return <TemplateEditor id={r.id} />;
    case 'session': return <SessionScreen id={r.id} />;
    case 'editSession': return <EditSessionScreen id={r.id} />;
    case 'exercise': return <ExerciseHistoryScreen id={r.id} />;
  }
}

const ROOTS: Record<Tab, () => React.ReactElement> = {
  workout: () => <WorkoutHome />, history: () => <HistoryScreen />, stats: () => <StatsScreen />,
  library: () => <LibraryScreen />, settings: () => <SettingsScreen />,
};

// shortcut: a tiny state-based navigator instead of a routing library; no deep links or browser history.
function Shell() {
  const c = useTheme();
  const [tab, setTab] = useState<Tab>('workout');
  const [stack, setStack] = useState<Route[]>([]);
  const nav = {
    push: (r: Route) => setStack(s => [...s, r]),
    pop: () => setStack(s => s.slice(0, -1)),
    reset: (next: Tab, r?: Route) => { setTab(next); setStack(r ? [r] : []); },
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!stack.length) return false;
      setStack(s => s.slice(0, -1));
      return true;
    });
    return () => sub.remove();
  }, [stack.length]);

  const top = stack[stack.length - 1];
  return (
    <NavCtx.Provider value={nav}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.card }} edges={['top', 'left', 'right', 'bottom']}>
        <View style={{ flex: 1 }}>{top ? renderRoute(top) : ROOTS[tab]()}</View>
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: c.border, backgroundColor: c.card }}>
          {TABS.map(({ tab: id, icon }) => {
            const on = id === tab && !top;
            return (
              <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: id === tab }} accessibilityLabel={t.tabs[id]}
                onPress={() => nav.reset(id)} style={{ flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 }}>
                <Text style={{ fontSize: 20 }} importantForAccessibility="no">{icon}</Text>
                <Text style={{ fontSize: 12, color: on ? c.primary : c.muted, fontWeight: on ? '700' : '400', textDecorationLine: id === tab ? 'underline' : 'none' }}>{t.tabs[id]}</Text>
              </Pressable>
            );
          })}
        </View>
      </SafeAreaView>
    </NavCtx.Provider>
  );
}

if (Platform.OS === 'web' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => undefined);
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <StoreProvider fallback={<View style={{ flex: 1 }} />}>
        <Shell />
      </StoreProvider>
    </SafeAreaProvider>
  );
}
