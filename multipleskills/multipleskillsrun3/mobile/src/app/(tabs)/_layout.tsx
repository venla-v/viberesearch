import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';

import { t } from '@/i18n';
import type { IconName } from '@/ui/components';
import { useColors } from '@/ui/theme';

function icon(name: IconName) {
  const TabIcon = ({ color, size }: { color: ColorValue; size: number }) => <Ionicons name={name} color={color as string} size={size} />;
  TabIcon.displayName = `TabIcon(${name})`;
  return TabIcon;
}

export default function TabLayout() {
  const c = useColors();
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: c.primary, tabBarInactiveTintColor: c.muted, tabBarLabelStyle: { fontSize: 12 } }}>
      <Tabs.Screen name="index" options={{ title: t('tab.workout'), tabBarIcon: icon('barbell-outline') }} />
      <Tabs.Screen name="templates" options={{ title: t('tab.templates'), tabBarIcon: icon('list-outline') }} />
      <Tabs.Screen name="history" options={{ title: t('tab.history'), tabBarIcon: icon('calendar-outline') }} />
      <Tabs.Screen name="stats" options={{ title: t('tab.stats'), tabBarIcon: icon('stats-chart-outline') }} />
      <Tabs.Screen name="settings" options={{ title: t('tab.settings'), tabBarIcon: icon('settings-outline') }} />
    </Tabs>
  );
}
