import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo } from 'react';
import { Text } from 'react-native';
import { useTheme } from '../../components/theme';
import { Button, Card, H2, P, Row, Screen } from '../../components/ui';
import { exerciseHistory, personalBests } from '../../core/history';
import { estimateOneRepMax } from '../../core/oneRepMax';
import { formatWeight } from '../../core/units';
import { formatDateTime, t } from '../../i18n';
import { useExercises, useStore } from '../../state/store';

/** Full history of one exercise (FR-22). */
export default function ExerciseHistory() {
  const th = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { byId } = useExercises();
  const sessions = useStore((s) => s.sessions);
  const unit = useStore((s) => s.settings.unit);
  const exercise = byId.get(id);
  const history = useMemo(() => exerciseHistory(sessions, id), [sessions, id]);
  const bests = useMemo(() => personalBests(sessions, id), [sessions, id]);
  const name = exercise?.name ?? t('common.unknownExercise');

  return (
    <Screen>
      <Stack.Screen options={{ title: name }} />
      <H2>{name}</H2>
      {exercise && <P muted style={{ marginBottom: 10 }}>{t(`muscle.${exercise.muscleGroup}`)}</P>}
      {history.length === 0 ? (
        <Card>
          <P muted>{t('exercises.noHistory')}</P>
        </Card>
      ) : (
        <>
          <Card>
            <H2>{t('exercises.bests')}</H2>
            <P>
              {t('exercises.heaviest')}: {formatWeight(bests.heaviestKg, unit)}
            </P>
            <P>
              {t('exercises.mostReps')}: {bests.mostReps ?? '–'}
            </P>
            <P>
              {t('exercises.bestE1rm')}: {formatWeight(bests.bestE1rmKg, unit)}
            </P>
            <Button compact variant="secondary" icon="stats-chart" label={t('exercises.viewProgress')} onPress={() => router.push({ pathname: '/stats', params: { exercise: id } })} />
          </Card>
          {history.map((p) => (
            <Card key={p.sessionId}>
              <Text style={{ color: th.text, fontSize: 16, fontWeight: '700' }}>{formatDateTime(p.date)}</Text>
              <P muted style={{ marginBottom: 4 }}>{p.sessionName}</P>
              {p.sets.map((s, i) => {
                const e1 = estimateOneRepMax(s.weightKg, s.reps);
                return (
                  <Row key={s.id} style={{ paddingVertical: 2 }}>
                    <Text style={{ color: th.text, fontSize: 16, width: 70 }}>{t('workout.setLabel', { n: i + 1 })}</Text>
                    <Text style={{ color: th.text, fontSize: 16, flex: 1 }}>
                      {formatWeight(s.weightKg, unit)} × {s.reps}
                    </Text>
                    {e1 != null && <Text style={{ color: th.textMuted, fontSize: 14 }}>e1RM {formatWeight(e1, unit)}</Text>}
                  </Row>
                );
              })}
              {p.note ? <P muted style={{ fontStyle: 'italic' }}>{p.note}</P> : null}
              <Button compact variant="ghost" label={t('history.detail')} onPress={() => router.push(`/session/${p.sessionId}`)} />
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
