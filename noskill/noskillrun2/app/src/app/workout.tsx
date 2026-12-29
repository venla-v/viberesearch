import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform, Text, Vibration, View } from 'react-native';
import { confirm, notify, prompt, showDialog } from '../components/Dialog';
import { Button, Card, Field, Muted, Row, Screen } from '../components/ui';
import { WorkoutEditor } from '../components/WorkoutEditor';
import { cleanUp, completeAllSets, countIncompleteSets, finishWorkout, formatClock, workoutToTemplate } from '../core/workout';
import type { ActiveWorkout } from '../core/types';
import { t } from '../i18n';
import { useNow } from '../lib/hooks';
import { useData } from '../store/data';
import { useWorkout } from '../store/workout';
import { space, useTheme } from '../theme';

function RestTimer() {
  const th = useTheme();
  const endsAt = useWorkout((s) => s.restEndsAt);
  const setRest = useWorkout((s) => s.setRest);
  const now = useNow(500);
  const notified = useRef<number | null>(null);
  const remaining = endsAt ? endsAt - now : 0;
  useEffect(() => {
    if (endsAt && remaining <= 0 && notified.current !== endsAt) {
      notified.current = endsAt;
      if (Platform.OS !== 'web') Vibration.vibrate(400);
    }
  }, [endsAt, remaining]);
  if (!endsAt) return null;
  if (remaining <= -5000) {
    setTimeout(() => setRest(null), 0);
    return null;
  }
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: 12, backgroundColor: th.cardAlt, borderWidth: 1.5, borderColor: th.primary }}
    >
      <Text style={{ color: th.text, fontSize: 18, fontWeight: '700', flex: 1 }}>
        {remaining > 0 ? `${t('workout.rest')} ${formatClock(remaining)}` : t('workout.restDone')}
      </Text>
      {remaining > 0 ? <Button small kind="secondary" title={t('workout.restAdd')} onPress={() => setRest(endsAt + 30000)} /> : null}
      <Button small kind="secondary" title={t('workout.restSkip')} onPress={() => setRest(null)} />
    </View>
  );
}

export default function WorkoutScreen() {
  const router = useRouter();
  const th = useTheme();
  const active = useWorkout((s) => s.active);
  const update = useWorkout((s) => s.update);
  const restSec = useData((s) => s.settings.restTimerSec);
  const now = useNow(1000);

  if (!active) {
    return (
      <Screen>
        <Stack.Screen options={{ title: t('workout.title') }} />
        <Muted>{t('workout.noActive')}</Muted>
        <Button title={t('workout.goHome')} onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const onChange = (fn: (w: ActiveWorkout) => ActiveWorkout) => update(fn);

  const finish = async () => {
    let w = useWorkout.getState().active!;
    if (cleanUp(w).exercises.length === 0) {
      if (await confirm(t('workout.discardConfirmTitle'), t('workout.nothingLogged'), t('workout.discard'))) {
        useWorkout.getState().clear();
        router.replace('/');
      }
      return;
    }
    const incomplete = countIncompleteSets(w);
    if (incomplete > 0) {
      const r = await showDialog({
        title: t('workout.incompleteTitle'),
        message: t('workout.incompleteMessage', { count: incomplete }),
        buttons: [
          { label: t('common.cancel'), value: 'cancel', kind: 'secondary' },
          { label: t('workout.finishAnyway'), value: 'finish', kind: 'secondary' },
          { label: t('workout.completeAllAndFinish'), value: 'complete', kind: 'primary' },
        ],
      });
      if (r.button === 'cancel') return;
      if (r.button === 'complete') w = completeAllSets(w);
    } else if (!(await confirm(t('workout.finishConfirmTitle'), t('workout.finishConfirm'), t('workout.finish'), false))) {
      return;
    }
    const session = finishWorkout(w, Date.now());
    useData.getState().saveSession(session);
    useWorkout.getState().clear();
    router.replace({ pathname: '/session/[id]', params: { id: session.id, finished: '1' } });
  };

  const discard = async () => {
    if (await confirm(t('workout.discardConfirmTitle'), t('workout.discardConfirm'), t('workout.discard'))) {
      useWorkout.getState().clear();
      router.replace('/');
    }
  };

  const saveAsTemplate = async () => {
    const name = await prompt(t('workout.saveAsTemplate'), t('workout.templateName'), active.name);
    if (!name?.trim()) return;
    useData.getState().saveTemplate(workoutToTemplate(active, name, Date.now()));
    await notify(t('workout.templateSaved'));
  };

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: active.name,
          headerRight: () => <Button small kind="success" title={t('workout.finish')} onPress={finish} style={{ marginRight: 8 }} testID="finish-workout" />,
        }}
      />
      <Card>
        <Field label={t('workout.name')} value={active.name} onChangeText={(name) => onChange((w) => ({ ...w, name }))} />
        <Row style={{ justifyContent: 'space-between' }}>
          <Muted>{t('workout.elapsed')}</Muted>
          <Text accessibilityLabel={`${t('workout.elapsed')} ${formatClock(now - active.startedAt)}`} style={{ color: th.text, fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
            {formatClock(now - active.startedAt)}
          </Text>
        </Row>
      </Card>
      <RestTimer />
      <WorkoutEditor<ActiveWorkout>
        mode="active"
        workout={active}
        onChange={onChange}
        excludeSessionId={active.id}
        onSetCompleted={() => {
          if (restSec > 0) useWorkout.getState().setRest(Date.now() + restSec * 1000);
        }}
      />
      <Field label={t('workout.note')} value={active.note ?? ''} onChangeText={(note) => onChange((w) => ({ ...w, note }))} multiline style={{ minHeight: 72, paddingTop: 10 }} />
      <Button kind="success" icon="checkmark-done" title={t('workout.finish')} onPress={finish} />
      {!active.templateId && active.exercises.length > 0 ? (
        <Button kind="secondary" icon="save-outline" title={t('workout.saveAsTemplate')} onPress={saveAsTemplate} />
      ) : null}
      <Button kind="danger" icon="trash-outline" title={t('workout.discard')} onPress={discard} testID="discard-workout" />
    </Screen>
  );
}
