import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { FlatList, View } from 'react-native';
import { useTheme } from '../../components/theme';
import { Card, ListItem, P } from '../../components/ui';
import { finishedSessions } from '../../core/history';
import { countCompletedSets, formatDuration, sessionDurationMs } from '../../core/workout';
import { formatDateTime, t } from '../../i18n';
import { useExercises, useStore } from '../../state/store';

export default function History() {
  const th = useTheme();
  const sessions = useStore((s) => s.sessions);
  const list = useMemo(() => finishedSessions(sessions), [sessions]);
  const { byId } = useExercises();

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: th.bg }}
      contentContainerStyle={{ padding: 16, alignItems: 'center' }}
      data={list}
      keyExtractor={(s) => s.id}
      initialNumToRender={15}
      ListEmptyComponent={
        <Card style={{ width: '100%', maxWidth: 720 }}>
          <P muted>{t('history.empty')}</P>
        </Card>
      }
      renderItem={({ item }) => (
        <View style={{ width: '100%', maxWidth: 720 }}>
          <ListItem
            title={item.name}
            subtitle={[
              formatDateTime(item.startedAt),
              formatDuration(sessionDurationMs(item)),
              t('history.sets', { count: countCompletedSets(item) }),
              item.exercises.map((e) => byId.get(e.exerciseId)?.name ?? t('common.unknownExercise')).join(', '),
            ].join(' · ')}
            onPress={() => router.push(`/session/${item.id}`)}
          />
        </View>
      )}
    />
  );
}
