import { router } from 'expo-router';
import { useMemo } from 'react';
import { SectionList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ListItem, Text } from '@/components/ui';
import { finished } from '@/core/history';
import { durationMs, formatDuration } from '@/core/workout';
import { formatDate, t } from '@/i18n';
import { exerciseById, useApp } from '@/store/store';
import { space, useTheme } from '@/theme';

export default function HistoryScreen() {
  const { c } = useTheme();
  const data = useApp((s) => s.data);
  const sections = useMemo(() => {
    const groups = new Map<string, ReturnType<typeof finished>>();
    for (const w of finished(Object.values(data.workouts))) {
      const key = formatDate(w.startedAt, { month: 'long', year: 'numeric' });
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(w);
    }
    return [...groups].map(([title, items]) => ({ title, data: items }));
  }, [data.workouts]);

  return (
    <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: c.bg }}>
      <SectionList
        sections={sections}
        keyExtractor={(w) => w.id}
        contentContainerStyle={{ padding: space.lg, width: '100%', maxWidth: 720, alignSelf: 'center' }}
        ListEmptyComponent={<Text variant="muted">{t('history.empty')}</Text>}
        renderSectionHeader={({ section }) => (
          <View style={{ backgroundColor: c.bg, paddingTop: space.lg, paddingBottom: space.xs }}>
            <Text variant="heading">{section.title}</Text>
          </View>
        )}
        renderItem={({ item: w }) => {
          const sets = w.exercises.reduce((n, e) => n + e.sets.length, 0);
          const names = w.exercises.map((e) => exerciseById(data, e.exerciseId)?.name ?? t('exercise.unknown')).join(', ');
          return (
            <ListItem
              testID={`history-item-${w.name}`}
              title={`${w.name} · ${formatDate(w.startedAt, { weekday: 'short', day: 'numeric', month: 'short' })}`}
              subtitle={`${formatDuration(durationMs(w))} · ${t('history.sets', { n: sets })}${names ? ' · ' + names : ''}`}
              onPress={() => router.push({ pathname: '/history/[id]', params: { id: w.id } })}
            />
          );
        }}
      />
    </SafeAreaView>
  );
}
