import { router } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { ActiveWorkoutBanner } from '../../components/ActiveWorkoutBanner';
import { Banner } from '../../components/ui';
import { finishedWorkouts } from '../../core/history';
import { formatDuration, workoutDuration } from '../../core/workout';
import { formatDateTime, t } from '../../i18n';
import { exerciseName, useExercises, useWorkouts } from '../../state/store';
import { useTheme } from '../../theme';
import { useNow } from '../../hooks';

/** FR-21: browse past workouts, newest first. */
export default function History() {
  const th = useTheme();
  const workouts = useWorkouts();
  const { byId } = useExercises();
  const list = useMemo(() => finishedWorkouts(workouts), [workouts]);
  const now = useNow();

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: th.bg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40, width: '100%', maxWidth: 720, alignSelf: 'center' }}
      data={list}
      keyExtractor={(w) => w.id}
      initialNumToRender={15}
      ListHeaderComponent={
        <View>
          <ActiveWorkoutBanner />
          {list.length === 0 ? <Banner tone="info">{t('history.empty')}</Banner> : null}
        </View>
      }
      renderItem={({ item: w }) => {
        const sets = w.exercises.reduce((n, e) => n + e.sets.length, 0);
        const label = `${w.name}, ${formatDateTime(w.startedAt)}, ${formatDuration(workoutDuration(w, now))}, ${t('history.volume', { sets, exercises: w.exercises.length })}`;
        return (
          <Pressable
            onPress={() => router.push(`/history/${w.id}`)}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={({ pressed }) => ({
              backgroundColor: pressed ? th.cardAlt : th.card,
              borderColor: th.border,
              borderWidth: 1,
              borderRadius: 12,
              padding: 14,
              marginBottom: 10,
            })}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: th.text, fontSize: 17, fontWeight: '700', flex: 1 }}>{w.name}</Text>
              <Text style={{ color: th.textMuted, fontSize: 14 }}>{formatDuration(workoutDuration(w, now))}</Text>
            </View>
            <Text style={{ color: th.textMuted, fontSize: 14, marginVertical: 2 }}>{formatDateTime(w.startedAt)}</Text>
            <Text style={{ color: th.text, fontSize: 14 }} numberOfLines={2}>
              {w.exercises.map((e) => `${exerciseName(byId, e.exerciseId)} ×${e.sets.length}`).join(' · ')}
            </Text>
          </Pressable>
        );
      }}
    />
  );
}
