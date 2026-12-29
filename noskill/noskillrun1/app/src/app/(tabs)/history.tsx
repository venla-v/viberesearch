import { router } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, View } from 'react-native';
import { finishedWorkouts } from '../../core/history';
import { formatDuration } from '../../core/units';
import { workoutSummary } from '../../core/workout';
import { formatDateTime, strings } from '../../i18n';
import { exerciseName, useStore } from '../../store/store';
import { Body, ListRow } from '../../ui/components';
import { useTheme } from '../../ui/theme';

const s = strings.history;

export default function History() {
  const workouts = useStore((st) => st.workouts);
  const custom = useStore((st) => st.customExercises);
  const theme = useTheme();
  const list = useMemo(() => finishedWorkouts(workouts), [workouts]);

  return (
    <FlatList
      style={{ backgroundColor: theme.bg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 100, width: '100%', maxWidth: 760, alignSelf: 'center' }}
      data={list}
      keyExtractor={(w) => w.id}
      initialNumToRender={20}
      ListEmptyComponent={<Body muted>{s.empty}</Body>}
      renderItem={({ item: w }) => {
        const sum = workoutSummary(w);
        const names = w.exercises.map((e) => exerciseName({ customExercises: custom }, e.exerciseId));
        return (
          <View style={{ backgroundColor: theme.card, borderRadius: 12, borderWidth: 1, borderColor: theme.border, paddingHorizontal: 12, marginBottom: 10 }}>
            <ListRow
              title={w.name}
              subtitle={`${formatDateTime(w.startedAt)} · ${formatDuration(w.durationSec)} · ${s.sets(sum.sets)}${names.length ? `\n${names.slice(0, 5).join(', ')}${names.length > 5 ? '…' : ''}` : ''}`}
              onPress={() => router.push(`/history/${w.id}`)}
            />
          </View>
        );
      }}
    />
  );
}
