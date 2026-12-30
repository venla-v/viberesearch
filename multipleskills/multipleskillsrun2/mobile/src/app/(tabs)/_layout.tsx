import { Tabs } from 'expo-router';
import { Icon, type IconName } from '@/components/Icon';
import { t } from '@/i18n';
import { useTheme } from '@/theme';

const tab = (icon: IconName) => ({ color }: { color: unknown }) => <Icon name={icon} color={String(color)} size={26} />;

export default function TabLayout() {
  const { c } = useTheme();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: c.text,
        tabBarInactiveTintColor: c.textMuted,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border, minHeight: 60 },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        headerStyle: { backgroundColor: c.surface },
        headerTintColor: c.text,
        headerTitleStyle: { fontWeight: '800' },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('tabs.train'), tabBarIcon: tab('train') }} />
      <Tabs.Screen name="history" options={{ title: t('tabs.history'), tabBarIcon: tab('history') }} />
      <Tabs.Screen name="progress" options={{ title: t('tabs.progress'), tabBarIcon: tab('progress') }} />
      <Tabs.Screen name="exercises" options={{ title: t('tabs.exercises'), tabBarIcon: tab('exercises') }} />
      <Tabs.Screen name="settings" options={{ title: t('tabs.settings'), tabBarIcon: tab('settings') }} />
    </Tabs>
  );
}
