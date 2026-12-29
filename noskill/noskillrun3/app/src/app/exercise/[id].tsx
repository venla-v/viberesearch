// Full history of a single exercise (FR-22) with its progress graph.

import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { LineChart } from '../../components/Charts';
import { Card, EmptyState, ListItem, Row, Screen, T } from '../../components/ui';
import { findExercise } from '../../core/exerciseLibrary';
import { exerciseHistory, personalBests, summariseSets } from '../../core/history';
import { exerciseProgress } from '../../core/stats';
import { formatWeight, kgToUnit, roundTo } from '../../core/units';
import { formatDate, t } from '../../i18n';
import { useAppState } from '../../store/store';

export default function ExerciseHistoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const workouts = useAppState((d) => d.workouts);
  const custom = useAppState((d) => d.exercises);
  const unit = useAppState((d) => d.settings.unit);
  const ex = findExercise(custom, id);
  const sessions = useMemo(() => exerciseHistory(workouts, id), [workouts, id]);
  const pb = useMemo(() => personalBests(workouts, id), [workouts, id]);
  const progress = useMemo(() => exerciseProgress(workouts, id), [workouts, id]);
  const fmt = (kg: number | null) => formatWeight(kg, unit);
  const name = ex?.name ?? t('common.unknownExercise');

  return (
    <>
      <Stack.Screen options={{ title: name }} />
      <Screen>
        <T variant="title">{name}</T>
        {ex ? <T variant="muted">{`${t(`muscle.${ex.muscleGroup}`)} · ${t(`equipment.${ex.equipment}`)}`}</T> : null}
        {sessions.length === 0 ? (
          <EmptyState text={t('history.noExerciseHistory')} />
        ) : (
          <>
            <Card>
              <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <Stat label={t('history.timesDone')} value={String(sessions.length)} />
                <Stat label={t('history.heaviest')} value={fmt(pb.heaviestWeight)} />
                <Stat label={t('history.bestE1rm')} value={fmt(pb.bestE1rm)} />
              </Row>
            </Card>
            {progress.length > 0 ? (
              <Card>
                <T variant="heading">{t('stats.progress')}</T>
                <LineChart
                  title={`${t('stats.progress')}: ${name}`}
                  yFormat={(v) => `${roundTo(v, 1)}`}
                  series={[
                    {
                      label: t('stats.e1rm'),
                      points: progress
                        .filter((p) => p.e1rm !== null)
                        .map((p) => ({ t: p.t, value: kgToUnit(p.e1rm as number, unit) })),
                      marker: 'circle',
                      color: 0,
                    },
                    {
                      label: t('stats.topSet'),
                      points: progress.map((p) => ({ t: p.t, value: kgToUnit(p.topSet, unit) })),
                      marker: 'square',
                      color: 1,
                    },
                  ]}
                />
              </Card>
            ) : null}
            {sessions.map((s) => (
              <ListItem
                key={s.workoutId}
                title={`${formatDate(s.date)} · ${s.workoutName}`}
                subtitle={summariseSets(s.sets, fmt)}
                onPress={() => router.push({ pathname: '/past/[id]', params: { id: s.workoutId } })}
              />
            ))}
          </>
        )}
      </Screen>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card style={{ flexGrow: 1, minWidth: 100, borderWidth: 0, padding: 8 }}>
      <T variant="small">{label}</T>
      <T variant="heading">{value}</T>
    </Card>
  );
}
