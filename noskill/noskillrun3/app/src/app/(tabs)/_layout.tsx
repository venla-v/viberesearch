import { Tabs } from 'expo-router';
import { Icon, type IconName } from '../../components/Icon';
import { t, type TKey } from '../../i18n';
import { useTheme } from '../../theme/theme';

const TABS: { name: string; title: TKey; icon: IconName }[] = [
  { name: 'index', title: 'tabs.workout', icon: 'dumbbell' },
  { name: 'templates', title: 'tabs.templates', icon: 'list' },
  { name: 'history', title: 'tabs.history', icon: 'history' },
  { name: 'stats', title: 'tabs.stats', icon: 'chart' },
  { name: 'settings', title: 'tabs.settings', icon: 'settings' },
];

export default function TabLayout() {
  const c = useTheme();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.textMuted,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        headerTitleStyle: { fontWeight: '700' },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: t(tab.title),
            tabBarIcon: ({ color }) => <Icon name={tab.icon} color={String(color)} size={24} />,
          }}
        />
      ))}
    </Tabs>
  );
}
