import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, View } from 'react-native';
import { ListItem, Muted } from '../../components/ui';
import { isCountable, liveSessions } from '../../core/history';
import { durationMs, formatDuration } from '../../core/workout';
import { formatDateTime, t } from '../../i18n';
import { useExerciseName } from '../../lib/hooks';
import { useData } from '../../store/data';
import { space, useTheme } from '../../theme';

export default function History() {
  const router = useRouter();
  const th = useTheme();
  const map = useData((s) => s.sessions);
  const sessions = useMemo(() => liveSessions(map), [map]);
  const name = useExerciseName();

  return (
    <View style={{ flex: 1, backgroundColor: th.bg }}>
      <FlatList
        data={sessions}
        keyExtractor={(s) => s.id}
        contentContainerStyle={{ padding: space.lg, width: '100%', maxWidth: 720, alignSelf: 'center' }}
        ListEmptyComponent={<Muted>{t('history.empty')}</Muted>}
        initialNumToRender={20}
        renderItem={({ item: s }) => {
          const sets = s.exercises.reduce((n, e) => n + e.sets.filter(isCountable).length, 0);
          return (
            <ListItem
              title={s.name}
              subtitle={`${formatDateTime(s.startedAt)} · ${formatDuration(durationMs(s))} · ${t('history.sets', { count: sets })}\n${s.exercises.map((e) => name(e.exerciseId)).join(', ')}`}
              onPress={() => router.push({ pathname: '/session/[id]', params: { id: s.id } })}
            />
          );
        }}
      />
    </View>
  );
}
