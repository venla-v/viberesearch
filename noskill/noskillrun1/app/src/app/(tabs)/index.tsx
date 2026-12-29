import { useShallow } from 'zustand/react/shallow';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { finishedWorkouts } from '../../core/history';
import { formatDuration } from '../../core/units';
import { elapsedSec } from '../../core/workout';
import { formatDate, strings } from '../../i18n';
import { actions, exerciseName, liveTemplates, useStore } from '../../store/store';
import { Body, Button, Card, Gap, Heading, ListRow, Screen, Small } from '../../ui/components';

const s = strings.home;

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export default function Home() {
  const active = useStore((st) => st.active);
  const templates = useStore(useShallow(liveTemplates));
  const workouts = useStore((st) => st.workouts);
  const custom = useStore((st) => st.customExercises);
  const now = useNow();
  const last = finishedWorkouts(workouts)[0];

  const start = (templateId?: string) => {
    actions.startWorkout(templateId);
    router.push('/workout');
  };

  return (
    <Screen>
      {active ? (
        <Card>
          <Heading level={3}>{s.resumeTitle}</Heading>
          <Body muted>{s.resumeHint(active.name, formatDuration(elapsedSec(active, now)))}</Body>
          <Gap h={12} />
          <Button testID="resume-workout" icon="play" label={s.resume} onPress={() => router.push('/workout')} />
        </Card>
      ) : (
        <Card>
          <Heading level={1}>{s.title}</Heading>
          <Button testID="start-empty" icon="add-circle" label={s.startEmpty} onPress={() => start()} accessibilityHint={s.startEmptyHint} />
          <Small style={{ marginTop: 6 }}>{s.startEmptyHint}</Small>
        </Card>
      )}

      <Card>
        <Heading>{s.fromTemplate}</Heading>
        {templates.length === 0 ? (
          <>
            <Body muted>{s.noTemplates}</Body>
            <Gap h={12} />
            <Button variant="secondary" icon="create" label={s.createTemplate} onPress={() => router.push('/templates')} />
          </>
        ) : (
          templates.map((t) => (
            <ListRow
              key={t.id}
              testID={`start-template-${t.name}`}
              icon="barbell-outline"
              title={t.name}
              subtitle={
                t.exercises.length === 0
                  ? s.exercisesCount(0)
                  : t.exercises
                      .slice(0, 4)
                      .map((e) => exerciseName({ customExercises: custom }, e.exerciseId))
                      .join(', ') + (t.exercises.length > 4 ? '…' : '')
              }
              accessibilityLabel={`${strings.templates.start}: ${t.name}`}
              onPress={() => (active ? router.push('/workout') : start(t.id))}
            />
          ))
        )}
      </Card>

      {last ? (
        <Card>
          <Heading level={3}>{s.lastWorkout}</Heading>
          <ListRow
            title={last.name}
            subtitle={`${formatDate(last.startedAt)} · ${formatDuration(last.durationSec)} · ${s.exercisesCount(last.exercises.length)}`}
            onPress={() => router.push(`/history/${last.id}`)}
          />
        </Card>
      ) : null}
      <View />
    </Screen>
  );
}
