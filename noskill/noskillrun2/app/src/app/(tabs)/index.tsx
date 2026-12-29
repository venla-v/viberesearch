import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Body, Button, Card, H1, H2, ListItem, Muted, Row, Screen } from '../../components/ui';
import { liveSessions } from '../../core/history';
import { liveTemplates } from '../../core/templates';
import { durationMs, formatClock, formatDuration } from '../../core/workout';
import { formatDateTime, t } from '../../i18n';
import { useExerciseName, useNow } from '../../lib/hooks';
import { beginWorkout } from '../../lib/startWorkout';
import { useData } from '../../store/data';
import { useWorkout } from '../../store/workout';

export default function Home() {
  const router = useRouter();
  const active = useWorkout((s) => s.active);
  const templatesMap = useData((s) => s.templates);
  const sessionsMap = useData((s) => s.sessions);
  const templates = useMemo(() => liveTemplates(templatesMap), [templatesMap]);
  const last = useMemo(() => liveSessions(sessionsMap)[0], [sessionsMap]);
  const name = useExerciseName();
  const now = useNow(active ? 1000 : 60000);

  return (
    <Screen>
      {active ? (
        <Card>
          <H2>{t('home.resumeTitle')}</H2>
          <Body>
            {active.name} · {formatClock(now - active.startedAt)}
          </Body>
          <Button icon="play" title={t('home.resume')} onPress={() => router.push('/workout')} testID="resume-workout" />
        </Card>
      ) : null}

      <H1>{t('home.title')}</H1>
      <Card>
        <Button icon="add" title={t('home.startEmpty')} onPress={() => beginWorkout(router)} testID="start-empty" />
        <Muted>{t('home.startEmptyHint')}</Muted>
      </Card>

      <Card>
        <H2>{t('home.fromTemplate')}</H2>
        {templates.length === 0 ? (
          <>
            <Muted>{t('home.noTemplates')}</Muted>
            <Button kind="secondary" icon="create-outline" title={t('home.createTemplate')} onPress={() => router.push({ pathname: '/template/[id]', params: { id: 'new' } })} />
          </>
        ) : (
          templates.map((tpl) => (
            <ListItem
              key={tpl.id}
              title={tpl.name}
              subtitle={tpl.exercises.map((e) => name(e.exerciseId)).join(', ') || t('home.exercisesCount', { count: 0 })}
              right={<Button small title={t('common.start')} onPress={() => beginWorkout(router, tpl.id)} accessibilityLabel={`${t('common.start')} ${tpl.name}`} />}
            />
          ))
        )}
      </Card>

      {last ? (
        <Card>
          <H2>{t('home.lastWorkout')}</H2>
          <ListItem
            title={last.name}
            subtitle={`${formatDateTime(last.startedAt)} · ${formatDuration(durationMs(last))}`}
            onPress={() => router.push({ pathname: '/session/[id]', params: { id: last.id } })}
          />
          <Row>
            <Muted>{last.exercises.map((e) => name(e.exerciseId)).join(', ')}</Muted>
          </Row>
        </Card>
      ) : null}
    </Screen>
  );
}
