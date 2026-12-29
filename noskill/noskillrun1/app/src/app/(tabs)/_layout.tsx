import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import { useWindowDimensions } from 'react-native';
import { strings } from '../../i18n';
import { useTheme } from '../../ui/theme';

export default function TabLayout() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const wide = width >= 900; // sidebar on desktop browsers / tablets in landscape (NFR-30)
  const tab = (title: string, icon: keyof typeof Ionicons.glyphMap) => ({
    title,
    tabBarAccessibilityLabel: title,
    tabBarIcon: ({ color, size }: { color: unknown; size: number }) => <Ionicons name={icon} size={size} color={String(color)} />,
  });
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.muted,
        tabBarPosition: wide ? 'left' : 'bottom',
        tabBarVariant: wide ? 'material' : 'uikit',
        tabBarStyle: wide ? { width: 220 } : undefined,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        headerTitleStyle: { fontWeight: '700' },
      }}
    >
      <Tabs.Screen name="index" options={tab(strings.tabs.workout, 'barbell')} />
      <Tabs.Screen name="templates" options={tab(strings.tabs.templates, 'list')} />
      <Tabs.Screen name="history" options={tab(strings.tabs.history, 'time')} />
      <Tabs.Screen name="stats" options={tab(strings.tabs.stats, 'stats-chart')} />
      <Tabs.Screen name="settings" options={tab(strings.tabs.settings, 'settings')} />
    </Tabs>
  );
}
