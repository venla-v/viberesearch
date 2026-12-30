import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { exerciseHistory, summarizeSets } from '@/core/history';
import { RANGES, type Range } from '@/core/stats';
import { personalBests } from '@/core/strength';
import { t } from '@/i18n';
import { ProgressChart } from '@/progress-chart';
import { exerciseName, useStore } from '@/store';
import { useFormatWeight } from '@/units';
import { Card, Screen, Segmented, T } from '@/ui';

// Full history of one exercise (FR-22).
export default function ExerciseHistory() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessions = useStore((s) => s.sessions);
  const fmt = useFormatWeight();
  const [range, setRange] = useState<Range>('all');
  const list = exerciseHistory(sessions, id);
  const best = personalBests(sessions, id);
  return (
    <Screen>
      <Stack.Screen options={{ title: exerciseName(id) }} />
      {list.length === 0 ? (
        <T kind="secondary">{t('No finished workouts with this exercise yet.')}</T>
      ) : (
        <>
          <T>{t('Best: {w} heaviest set · {e} estimated 1RM', { w: fmt(best.weight), e: fmt(best.e1rm) })}</T>
          <Segmented label={t('Time range for graphs')} options={RANGES} value={range} onChange={setRange} />
          <ProgressChart sessions={sessions} exerciseId={id} range={range} />
          {list.map(({ session, sets }, i) => (
            <Card key={`${session.id}-${i}`} onPress={() => router.push(`/session/${session.id}`)} accessibilityLabel={t('Open workout from {date}', { date: new Date(session.startedAt).toDateString() })}>
              <T kind="label">{new Date(session.startedAt).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · {session.name}</T>
              <T>{summarizeSets(sets, fmt)}</T>
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
