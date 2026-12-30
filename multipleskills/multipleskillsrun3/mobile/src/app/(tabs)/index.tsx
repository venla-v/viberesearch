import { router } from 'expo-router';
import { useMemo } from 'react';

import { formatTime, t } from '@/i18n';
import { durationMs, formatDuration } from '@/lib/workout';
import { live, useStore } from '@/store/store';
import { Button, Card, Row, Screen, T } from '@/ui/components';
import { startWorkoutAndOpen as start, useNow } from '@/ui/hooks';

export default function Home() {
  const active = useStore((s) => s.active);
  const templatesMap = useStore((s) => s.templates);
  const templates = useMemo(() => live(templatesMap).sort((a, b) => a.name.localeCompare(b.name)), [templatesMap]);
  const now = useNow();

  return (
    <Screen>
      {active ? (
        <Card>
          <T v="h2">{t('home.inProgress')}</T>
          <T v="muted">{t('home.startedAt', { time: formatTime(active.startedAt), elapsed: formatDuration(durationMs(active, now)) })}</T>
          <Button v="primary" icon="play" label={t('home.resume')} onPress={() => router.push('/workout')} />
        </Card>
      ) : (
        <>
          <T v="title">{t('home.title')}</T>
          <Button v="primary" icon="add-circle-outline" label={t('home.startEmpty')} onPress={() => start()} testID="start-empty" />
          <T v="h2">{t('home.fromTemplate')}</T>
          {templates.length === 0 && (
            <Card>
              <T v="muted">{t('home.noTemplates')}</T>
              <Button label={t('home.createTemplate')} icon="create-outline" onPress={() => router.push('/templates')} />
            </Card>
          )}
          {templates.map((tp) => (
            <Card key={tp.id}>
              <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                <T v="h2" style={{ flexShrink: 1 }}>{tp.name || t('templates.untitled')}</T>
                <Button v="primary" icon="play" label={t('home.start')} a11yLabel={`${t('home.start')} ${tp.name}`} onPress={() => start(tp.id)} />
              </Row>
              <T v="muted">{t('home.exercises', { count: tp.exercises.length })}</T>
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
