import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StoreProvider, useStore } from './src/store';
import { NavDepth, NavProvider, Tab, useNav } from './src/nav';
import { useTheme } from './src/theme';
import { ActiveWorkout, NameTemplate, PickExercise, WorkoutHome } from './src/screens/Workout';
import { EditTemplate, TemplateList } from './src/screens/Templates';
import { ExerciseHistory, HistoryList, WorkoutDetail } from './src/screens/History';
import { Stats } from './src/screens/Stats';
import { Auth, Privacy, Settings } from './src/screens/Settings';

const TABS: [Tab, string, string][] = [
  ['workout', 'Workout', '🏋'], ['templates', 'Templates', '📋'], ['history', 'History', '🕘'], ['stats', 'Stats', '📈'], ['settings', 'Settings', '⚙'],
];
const ROOTS: Record<Tab, React.ComponentType> = { workout: WorkoutHome, templates: TemplateList, history: HistoryList, stats: Stats, settings: Settings };
const ROUTES: Record<string, React.ComponentType<any>> = {
  active: ActiveWorkout, pickExercise: PickExercise, nameTemplate: NameTemplate, editTemplate: EditTemplate,
  workoutDetail: WorkoutDetail, exerciseHistory: ExerciseHistory, auth: Auth, privacy: Privacy,
};

function Shell() {
  const t = useTheme();
  const nav = useNav();
  const { loaded } = useStore();
  if (!loaded) return <View style={[st.center, { backgroundColor: t.bg }]}><ActivityIndicator size="large" color={t.accent} /></View>;
  const Root = ROOTS[nav.tab];
  // Every screen in the stack stays mounted (hidden) so unsaved form state survives a detour, e.g. into the exercise picker.
  const layers = [<Root key="root" />, ...nav.stack.map((r, i) => { const C = ROUTES[r.name]; return <C key={i} {...(r.params ?? {})} />; })];
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {layers.map((el, i) => (
        <View key={`${nav.tab}-${i}`} style={{ flex: 1, display: i === layers.length - 1 ? 'flex' : 'none' }}>
          <NavDepth.Provider value={i}>{el}</NavDepth.Provider>
        </View>
      ))}
      <View accessibilityRole="tablist" style={[st.tabs, { backgroundColor: t.card, borderColor: t.border }]}>
        {TABS.map(([id, label, icon]) => {
          const on = nav.tab === id;
          return (
            <Pressable key={id} onPress={() => nav.setTab(id)} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }} style={st.tab}>
              <Text style={{ fontSize: 20 }} importantForAccessibility="no">{icon}</Text>
              <Text style={{ fontSize: 12, color: on ? t.accent : t.muted, fontWeight: on ? '800' : '500', textDecorationLine: on ? 'underline' : 'none' }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Root() {
  const t = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.card }} edges={['top', 'bottom']}>
      <StatusBar style="auto" />
      <Shell />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <NavProvider>
          <Root />
        </NavProvider>
      </StoreProvider>
    </SafeAreaProvider>
  );
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2 },
});
