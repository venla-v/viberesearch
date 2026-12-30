import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { formatDate, t } from '@/i18n';
import { exerciseHistory, personalBests } from '@/lib/history';
import { formatWeight } from '@/lib/units';
import { exerciseById, live, useStore } from '@/store/store';
import { Button, Card, Screen, T } from '@/ui/components';

export default function ExerciseHistory() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const map = useStore((s) => s.workouts);
  const unit = useStore((s) => s.settings.unit);
  const sessions = useMemo(() => exerciseHistory(live(map), id), [map, id]);
  const bests = useMemo(() => personalBests(live(map), id), [map, id]);
  const w = (kg: number) => `${formatWeight(kg, unit)} ${unit}`;

  return (
    <Screen>
      <T v="title">{exerciseById(id)?.name ?? t('common.unknownExercise')}</T>
      {bests && (
        <Card>
          <T>{t('history.bestWeight', { weight: w(bests.weight) })}</T>
          <T>{t('history.bestE1rm', { weight: w(bests.e1rm) })}</T>
          <Button icon="stats-chart-outline" label={t('history.viewStats')} onPress={() => router.push({ pathname: '/stats', params: { exercise: id } })} />
        </Card>
      )}
      {sessions.length === 0 && <T v="muted">{t('history.noSessions')}</T>}
      {sessions.map(({ workout, sets }) => (
        <Card key={workout.id}>
          <T v="label">{formatDate(workout.startedAt)}</T>
          <T>{sets.map((s) => `${formatWeight(s.weight, unit)}×${s.reps}`).join(',  ')}</T>
        </Card>
      ))}
    </Screen>
  );
}
