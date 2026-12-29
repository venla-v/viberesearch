import React from 'react';
import { Tabs } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/theme';
import { s } from '@/i18n';

export default function TabLayout() {
  const t = useTheme();
  const icon = (name: React.ComponentProps<typeof Ionicons>['name']) =>
    function TabIcon({ color, size }: { color: unknown; size: number }) {
      return <Ionicons name={name} color={String(color)} size={size} />;
    };
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: t.primary,
        tabBarInactiveTintColor: t.muted,
        tabBarStyle: { backgroundColor: t.card, borderTopColor: t.border },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        headerStyle: { backgroundColor: t.card },
        headerTintColor: t.text,
        sceneStyle: { backgroundColor: t.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: s.tabs.workout, tabBarIcon: icon('barbell') }} />
      <Tabs.Screen name="history" options={{ title: s.tabs.history, tabBarIcon: icon('calendar') }} />
      <Tabs.Screen name="stats" options={{ title: s.tabs.stats, tabBarIcon: icon('stats-chart') }} />
      <Tabs.Screen name="settings" options={{ title: s.tabs.settings, tabBarIcon: icon('settings') }} />
    </Tabs>
  );
}
