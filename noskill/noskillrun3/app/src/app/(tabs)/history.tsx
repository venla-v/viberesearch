// Browse past workouts (FR-21). Uses a virtualised list so years of history
// stay fast (NFR-10).

import { router } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { EmptyState, ListItem } from '../../components/ui';
import { findExercise } from '../../core/exerciseLibrary';
import { isCountedSet, sortedHistory } from '../../core/history';
import { formatDuration, workoutDurationMs } from '../../core/workout';
import { formatDateTime, t } from '../../i18n';
import { useAppState } from '../../store/store';
import { spacing, useTheme } from '../../theme/theme';

export default function History() {
  const workouts = useAppState((d) => d.workouts);
  const custom = useAppState((d) => d.exercises);
  const c = useTheme();
  const list = useMemo(() => sortedHistory(workouts), [workouts]);

  return (
    <View style={[styles.flex, { backgroundColor: c.background }]}>
      <FlatList
        data={list}
        keyExtractor={(w) => w.id}
        contentContainerStyle={styles.content}
        ListEmptyComponent={<EmptyState text={t('history.empty')} />}
        initialNumToRender={15}
        renderItem={({ item: w }) => {
          const sets = w.exercises.reduce((n, e) => n + e.sets.filter(isCountedSet).length, 0);
          const names = w.exercises.map((e) => findExercise(custom, e.exerciseId)?.name ?? t('common.unknownExercise'));
          return (
            <ListItem
              title={w.name}
              subtitle={`${formatDateTime(w.startedAt)} · ${formatDuration(workoutDurationMs(w))} · ${t('history.sets', { count: sets })}\n${names.join(', ')}`}
              onPress={() => router.push({ pathname: '/past/[id]', params: { id: w.id } })}
            />
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.sm, width: '100%', maxWidth: 720, alignSelf: 'center' },
});
