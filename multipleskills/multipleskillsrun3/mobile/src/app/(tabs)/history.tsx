import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable } from 'react-native';

import { formatDate, formatTime, t } from '@/i18n';
import { finishedWorkouts } from '@/lib/history';
import { durationMs, formatDuration } from '@/lib/workout';
import { live, useStore } from '@/store/store';
import { Card, Screen, T } from '@/ui/components';

export default function History() {
  const map = useStore((s) => s.workouts);
  const workouts = useMemo(() => finishedWorkouts(live(map)), [map]);
  return (
    <Screen>
      {workouts.length === 0 && <T v="muted">{t('history.empty')}</T>}
      {workouts.map((w) => (
        <Pressable key={w.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/history/[id]', params: { id: w.id } })}>
          <Card>
            <T v="h2">{w.templateName || t('history.defaultName')}</T>
            <T v="muted">{formatDate(w.startedAt)} · {formatTime(w.startedAt)}</T>
            <T v="small">{t('history.summary', { duration: formatDuration(durationMs(w)), exercises: w.exercises.length, sets: w.exercises.reduce((n, e) => n + e.sets.length, 0) })}</T>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
