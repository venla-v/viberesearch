import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { ExerciseProgressCharts } from '@/components/ProgressCharts';
import { Card, ListItem, Row, Screen, Segmented, Text } from '@/components/ui';
import { exerciseHistory, finished, personalBests } from '@/core/history';
import { RANGES, type Range } from '@/core/stats';
import { formatNumber, formatWeight, kgToUnit } from '@/core/units';
import { formatDate, t } from '@/i18n';
import { exerciseById, useApp } from '@/store/store';
import { space } from '@/theme';

/** FR-22: the full history of one exercise, with its progress charts and prediction. */
export default function ExerciseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useApp((s) => s.data);
  const unit = data.settings.settings.unit;
  const [range, setRange] = useState<Range>('6months');
  const ex = exerciseById(data, id);
  const workouts = useMemo(() => finished(Object.values(data.workouts)), [data.workouts]);
  const sessions = useMemo(() => exerciseHistory(workouts, id), [workouts, id]);
  const bests = useMemo(() => personalBests(workouts, id), [workouts, id]);
  const name = ex?.name ?? t('exercise.unknown');

  return (
    <Screen>
      <Stack.Screen options={{ title: name }} />
      <View style={{ gap: 2 }}>
        <Text variant="title">{name}</Text>
        {ex ? <Text variant="muted">{t(`muscle.${ex.muscleGroup}`)} · {t(`equipment.${ex.equipment}`)}</Text> : null}
      </View>
      {sessions.length === 0 ? <Text variant="muted">{t('exercise.noHistory')}</Text> : (
        <>
          <Row style={{ gap: space.md }}>
            <Card style={{ flex: 1 }}>
              <Text variant="small">{t('exercise.heaviest')}</Text>
              <Text variant="number">{formatWeight(bests.maxWeightKg, unit)}</Text>
            </Card>
            <Card style={{ flex: 1 }}>
              <Text variant="small">{t('exercise.bestE1rm')}</Text>
              <Text variant="number">{formatWeight(bests.maxE1rmKg, unit)}</Text>
            </Card>
            <Card style={{ flex: 1 }}>
              <Text variant="small">{t('exercise.mostReps')}</Text>
              <Text variant="number">{bests.maxReps ?? '–'}</Text>
            </Card>
          </Row>
          <Segmented label={t('progress.range')} value={range} onChange={setRange} options={RANGES.map((r) => ({ value: r, label: t(`progress.range.${r}`) }))} />
          <ExerciseProgressCharts exerciseId={id} exerciseName={name} range={range} workouts={workouts} />
          <Text variant="heading">{t('exercise.history')}</Text>
          <View testID="exercise-history">
            {sessions.map((s) => (
              <ListItem
                key={s.workoutId}
                title={`${formatDate(s.date)} · ${s.workoutName}`}
                subtitle={s.sets.map((x) => `${x.reps ?? '–'}×${x.weightKg == null ? '–' : formatNumber(kgToUnit(x.weightKg, unit), 1)}`).join(', ') + ` ${unit}`}
                onPress={() => router.push({ pathname: '/history/[id]', params: { id: s.workoutId } })}
              />
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}
