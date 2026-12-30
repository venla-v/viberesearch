import { router, Stack } from 'expo-router';

import { formatTime, t } from '@/i18n';
import { durationMs, formatDuration, incompleteSetCount } from '@/lib/workout';
import { discardActive, finishActive, updateActive } from '@/store/actions';
import { useStore } from '@/store/store';
import { Button, Card, Input, Row, Screen, T } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { useNow } from '@/ui/hooks';
import { WorkoutEditor } from '@/ui/WorkoutEditor';

export default function ActiveWorkout() {
  const active = useStore((s) => s.active);
  const now = useNow();

  if (!active) {
    return (
      <Screen>
        <T v="muted">{t('workout.empty')}</T>
        <Button label={t('tab.workout')} onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const finish = async () => {
    const incomplete = incompleteSetCount(active);
    const total = active.exercises.reduce((n, e) => n + e.sets.length, 0);
    if (total - incomplete === 0) {
      if (await confirm(t('workout.nothingLogged'), t('workout.discard'))) { discardActive(); router.replace('/'); }
      return;
    }
    if (incomplete > 0 && !(await confirm(t('workout.finishIncomplete', { count: incomplete }), t('workout.finish')))) return;
    const w = finishActive();
    if (w) router.replace({ pathname: '/history/[id]', params: { id: w.id } });
  };

  const discard = async () => {
    if (await confirm(t('workout.discardConfirm'), t('workout.discard'))) { discardActive(); router.replace('/'); }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: active.templateName || t('workout.title') }} />
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="muted">{formatTime(active.startedAt)}</T>
          <T v="title" accessibilityLabel={`${t('workout.elapsed')} ${formatDuration(durationMs(active, now))}`}>{formatDuration(durationMs(active, now))}</T>
        </Row>
        <Input label={t('workout.note')} value={active.note ?? ''} onChangeText={(note) => updateActive((w) => ({ ...w, note }))} />
      </Card>
      {active.exercises.length === 0 && <T v="muted">{t('workout.empty')}</T>}
      <WorkoutEditor workout={active} onChange={(w) => updateActive(() => w)} showPrevious />
      <Button icon="add" label={t('workout.addExercise')} onPress={() => router.push({ pathname: '/pick-exercise', params: { target: 'workout' } })} testID="add-exercise" />
      <Button v="primary" icon="flag-outline" label={t('workout.finish')} onPress={finish} testID="finish" />
      <Button v="danger" icon="trash-outline" label={t('workout.discard')} onPress={discard} />
    </Screen>
  );
}
