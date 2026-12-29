import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { WorkoutSummary } from '@gym/core';
import { Button, Empty, ListItem } from '../../components/ui';
import { useData } from '../../lib/AppContext';
import { fmtDate, fmtDuration } from '../../lib/format';
import { useTheme } from '../../lib/theme';

const PAGE = 50;

/** FR-21: browse past workouts. */
export default function History() {
  const { t } = useTranslation();
  const theme = useTheme();
  const [limit, setLimit] = useState(PAGE);
  const { data } = useData((s) => s.listWorkouts(limit, 0), [limit]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <FlatList<WorkoutSummary>
        data={data ?? []}
        keyExtractor={(w) => w.id}
        contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: 48 }}
        ListEmptyComponent={data ? <Empty title={t('history.empty')} hint={t('history.emptyHint')} /> : undefined}
        renderItem={({ item }) => (
          <ListItem
            title={`${item.name} · ${fmtDate(item.startedAt)}`}
            subtitle={[
              fmtDuration((item.endedAt ?? item.startedAt) - item.startedAt),
              t('history.sets', { count: item.setCount }),
              item.exerciseNames.slice(0, 4).join(', ') + (item.exerciseNames.length > 4 ? '…' : ''),
            ].join(' · ')}
            onPress={() => router.push(`/workout/${item.id}`)}
            accessibilityHint={t('history.openHint')}
          />
        )}
        ListFooterComponent={data && data.length >= limit ? <Button title={t('history.loadMore')} variant="secondary" onPress={() => setLimit((l) => l + PAGE)} /> : undefined}
      />
    </View>
  );
}
