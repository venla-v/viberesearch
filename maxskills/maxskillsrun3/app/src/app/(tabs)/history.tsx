import { router } from 'expo-router';

import { finished } from '@/core/history';
import { durationMs, formatDuration } from '@/core/workout';
import { t } from '@/i18n';
import { exerciseName, useStore } from '@/store';
import { Card, Screen, T } from '@/ui';

export default function History() {
  const sessions = useStore((s) => s.sessions);
  const list = finished(sessions);
  return (
    <Screen>
      {list.length === 0 && <T kind="secondary">{t('Finished workouts appear here.')}</T>}
      {list.map((s) => {
        const sets = s.exercises.reduce((n, e) => n + e.sets.length, 0);
        return (
          <Card key={s.id} onPress={() => router.push(`/session/${s.id}`)} accessibilityLabel={t('{name} on {date}', { name: s.name, date: new Date(s.startedAt).toDateString() })}>
            <T kind="heading">{s.name}</T>
            <T kind="secondary">
              {new Date(s.startedAt).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · {formatDuration(durationMs(s))} · {t(sets === 1 ? '{n} set' : '{n} sets', { n: sets })}
            </T>
            <T kind="secondary" numberOfLines={2}>{s.exercises.map((e) => exerciseName(e.exerciseId)).join(', ')}</T>
          </Card>
        );
      })}
    </Screen>
  );
}
