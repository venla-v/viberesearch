import { Tabs } from 'expo-router';
import { Text, type ColorValue } from 'react-native';

import { t } from '@/i18n';

// Text glyphs keep icons available offline on every platform without an icon font.
function TabIcon({ glyph, color }: { glyph: string; color: ColorValue }) {
  return <Text style={{ color, fontSize: 20 }} accessibilityElementsHidden importantForAccessibility="no" aria-hidden>{glyph}</Text>;
}

export default function TabLayout() {
  return (
    <Tabs screenOptions={{ tabBarLabelStyle: { fontSize: 12, fontWeight: '600' } }}>
      <Tabs.Screen name="index" options={{ title: t('Workout'), tabBarIcon: ({ color }) => <TabIcon glyph="▶" color={color} /> }} />
      <Tabs.Screen name="history" options={{ title: t('History'), tabBarIcon: ({ color }) => <TabIcon glyph="☰" color={color} /> }} />
      <Tabs.Screen name="stats" options={{ title: t('Progress'), tabBarIcon: ({ color }) => <TabIcon glyph="↗" color={color} /> }} />
      <Tabs.Screen name="settings" options={{ title: t('Settings'), tabBarIcon: ({ color }) => <TabIcon glyph="⚙" color={color} /> }} />
    </Tabs>
  );
}
