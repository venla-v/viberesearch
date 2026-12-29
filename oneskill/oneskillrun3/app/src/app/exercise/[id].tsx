import { HomeFallback } from '../../components/HomeFallback';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { useDialogs } from '../../components/Dialogs';
import { PredictionCard, WeightProgressCard } from '../../components/ProgressCharts';
import { Banner, Button, Card, Row, Screen, Segmented, Txt } from '../../components/ui';
import { exerciseHistory, personalBests } from '../../core/history';
import { estimateOneRepMax } from '../../core/oneRepMax';
import { TIME_RANGES, type TimeRange } from '../../core/stats';
import { formatWeight } from '../../core/units';
import { formatDate, t } from '../../i18n';
import { useExercises, useSettings, useStore, useWorkouts } from '../../state/store';
import { useTheme } from '../../theme';

/** FR-22: full history of a single exercise, with bests and progress. */
export default function ExerciseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const th = useTheme();
  const { byId } = useExercises();
  const { unit } = useSettings();
  const workouts = useWorkouts();
  const remove = useStore((s) => s.remove);
  const { confirm } = useDialogs();
  const [range, setRange] = useState<TimeRange>('all');
  const ex = byId.get(id ?? '');
  const hist = useMemo(() => exerciseHistory(workouts, id ?? ''), [workouts, id]);
  const bests = useMemo(() => personalBests(workouts, id ?? ''), [workouts, id]);

  if (!ex) {
    return (
      <Screen>
      <HomeFallback to={'/exercises'} />
        <Banner>{t('history.notFound')}</Banner>
      </Screen>
    );
  }

  const del = async () => {
    if (await confirm({ title: t('exercises.deleteTitle'), message: t('exercises.deleteMsg', { name: ex.name }), confirmLabel: t('common.delete'), destructive: true })) {
      remove('exercises', ex.id);
      router.back();
    }
  };

  return (
    <Screen>
      <HomeFallback to={'/exercises'} />
      <Stack.Screen options={{ title: ex.name }} />
      <Txt variant="title">{ex.name}</Txt>
      <Txt variant="muted" style={{ marginBottom: 12 }}>
        {t(`muscle.${ex.muscleGroup}`)} · {t(`equipment.${ex.equipment}`)} · {ex.builtIn ? t('exercises.builtIn') : t('exercises.custom')}
      </Txt>

      {hist.length === 0 ? (
        <Banner tone="info">{t('exercises.noHistory')}</Banner>
      ) : (
        <>
          {bests ? (
            <Card>
              <Txt variant="h3" style={{ marginBottom: 4 }}>{t('exercises.bests')}</Txt>
              <Txt>
                {t('exercises.heaviest')}: {formatWeight(bests.heaviestWeightKg, unit)} · {t('exercises.mostReps')}: {bests.mostReps} · {t('exercises.bestE1rm')}:{' '}
                {formatWeight(bests.bestE1rmKg, unit)}
              </Txt>
            </Card>
          ) : null}
          <Segmented label={t('stats.title')} value={range} onChange={setRange} options={TIME_RANGES.map((r) => ({ value: r, label: t(`stats.range.${r}`) }))} />
          <WeightProgressCard workouts={workouts} exerciseId={ex.id} exerciseName={ex.name} range={range} unit={unit} />
          <PredictionCard workouts={workouts} exerciseId={ex.id} exerciseName={ex.name} unit={unit} />
          <Txt variant="h2" style={{ marginTop: 8 }}>{t('exercises.history')}</Txt>
          {hist.map((h) => (
            <Pressable key={h.workoutId} onPress={() => router.push(`/history/${h.workoutId}`)} accessibilityRole="button">
              <Card>
                <Text style={{ color: th.text, fontWeight: '700', fontSize: 16, marginBottom: 4 }}>{formatDate(h.date)}</Text>
                {h.sets.map((s, i) => (
                  <Row key={s.id}>
                    <Text style={{ color: th.textMuted, width: 24 }}>{i + 1}</Text>
                    <Text style={{ color: th.text, fontSize: 15, flex: 1 }}>
                      {formatWeight(s.weightKg, unit)} × {s.reps}
                    </Text>
                    <Text style={{ color: th.textMuted, fontSize: 13 }}>
                      {t('stats.e1rm')} {formatWeight(estimateOneRepMax(s.weightKg, s.reps), unit)}
                    </Text>
                  </Row>
                ))}
              </Card>
            </Pressable>
          ))}
        </>
      )}
      {!ex.builtIn && !ex.deletedAt ? <Button title={t('common.delete')} variant="danger" onPress={del} style={{ marginTop: 12 }} /> : null}
    </Screen>
  );
}
