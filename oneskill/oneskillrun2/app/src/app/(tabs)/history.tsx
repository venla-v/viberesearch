import React, { useMemo } from 'react';
import { FlatList } from 'react-native';
import { useRouter } from 'expo-router';
import { Empty, ListRow, Screen } from '@/components/ui';
import { useDataStore } from '@/state/dataStore';
import { finishedSessions } from '@/core/history';
import { completedSetCount, formatDuration, sessionDurationMs } from '@/core/workout';
import { findExercise } from '@/core/exerciseLibrary';
import { fmt, formatDate, s } from '@/i18n';

/** FR-21: browse past workouts. */
export default function History() {
  const router = useRouter();
  const sessionsMap = useDataStore((st) => st.data.sessions);
  const custom = useDataStore((st) => st.data.exercises);
  const sessions = useMemo(() => finishedSessions(sessionsMap), [sessionsMap]);

  return (
    <Screen scroll={false}>
      <FlatList
        data={sessions}
        keyExtractor={(x) => x.id}
        contentContainerStyle={{ padding: 16, maxWidth: 720, width: '100%', alignSelf: 'center' }}
        ListEmptyComponent={<Empty text={s.history.empty} />}
        initialNumToRender={20}
        renderItem={({ item }) => (
          <ListRow
            title={`${item.name} · ${formatDate(item.startedAt, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}`}
            subtitle={`${formatDuration(sessionDurationMs(item))} · ${fmt(s.history.sets, { n: completedSetCount(item) })} · ${item.exercises
              .map((e) => findExercise(custom, e.exerciseId)?.name ?? s.common.unknownExercise)
              .join(', ')}`}
            onPress={() => router.push({ pathname: '/session/[id]', params: { id: item.id } })}
          />
        )}
      />
    </Screen>
  );
}
