import { router, Stack } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RestTimer } from '@/components/RestTimer';
import { Button, confirm, notify, Row, Text } from '@/components/ui';
import { useNow } from '@/components/useNow';
import { WorkoutEditor } from '@/components/WorkoutEditor';
import { finished } from '@/core/history';
import type { Workout } from '@/core/types';
import { formatClock, incompleteSetCount } from '@/core/workout';
import { formatTime, t, tn } from '@/i18n';
import { useApp } from '@/store/store';
import { radius, space, useTheme } from '@/theme';

export default function ActiveWorkoutScreen() {
  const { c } = useTheme();
  const active = useApp((s) => s.activeWorkout);
  const workouts = useApp((s) => s.data.workouts);
  const settings = useApp((s) => s.data.settings.settings);
  const updateActive = useApp((s) => s.updateActive);
  const finishActive = useApp((s) => s.finishActive);
  const discardActive = useApp((s) => s.discardActive);
  const startRest = useApp((s) => s.startRest);
  const now = useNow(1000, !!active);
  const history = useMemo(() => finished(Object.values(workouts)), [workouts]);
  const onEdit = useCallback((fn: (w: Workout, now: number) => Workout) => updateActive(fn), [updateActive]);
  const onSetDone = useCallback(() => {
    if (settings.restTimerEnabled) startRest(settings.restTimerSeconds);
  }, [settings.restTimerEnabled, settings.restTimerSeconds, startRest]);

  if (!active) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, padding: space.lg, gap: space.lg }}>
        <Stack.Screen options={{ title: t('workout.title') }} />
        <Text variant="muted">{t('history.notFound')}</Text>
        <Button title={t('common.close')} onPress={() => router.replace('/')} />
      </View>
    );
  }

  async function finish() {
    const w = useApp.getState().activeWorkout!;
    const total = w.exercises.reduce((n, e) => n + e.sets.length, 0);
    const incomplete = incompleteSetCount(w);
    if (total === 0 || incomplete === total) return notify(t('workout.finishNothing'), t('workout.finishTitle'));
    if (incomplete > 0 && !(await confirm(t('workout.finishTitle'), tn(incomplete, 'workout.finishIncompleteOne', 'workout.finishIncomplete'), t('workout.finish')))) return;
    const id = finishActive();
    if (id) router.replace({ pathname: '/history/[id]', params: { id } });
  }

  async function discard() {
    if (await confirm(t('workout.discardTitle'), t('workout.discardBody'), t('workout.discard'))) {
      discardActive();
      router.replace('/');
    }
  }

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen
        options={{
          title: formatClock(now - active.startedAt),
          headerRight: () => <Button kind="primary" title={t('workout.finish')} onPress={finish} testID="finish-workout" style={{ minHeight: 40, marginRight: Platform.OS === 'web' ? space.md : 0 }} />,
        }}
      />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 48, width: '100%', maxWidth: 720, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
          <View style={{ gap: space.xs }}>
            <TextInput
              accessibilityLabel={t('workout.name')}
              value={active.name}
              onChangeText={(name) => updateActive((w, n) => ({ ...w, name, updatedAt: n }))}
              maxLength={60}
              style={{ fontSize: 26, fontWeight: '800', color: c.text, minHeight: 44 }}
              testID="workout-name"
            />
            <Row>
              <Text variant="muted" accessibilityLabel={`${t('workout.elapsed')}: ${formatClock(now - active.startedAt)}`}>
                {t('workout.started', { time: formatTime(active.startedAt) })} · {formatClock(now - active.startedAt)}
              </Text>
            </Row>
          </View>
          <WorkoutEditor workout={active} onEdit={onEdit} history={history} onSetDone={onSetDone} testID="workout-editor" />
          <TextInput
            accessibilityLabel={t('workout.workoutNote')}
            placeholder={t('workout.workoutNote')}
            placeholderTextColor={c.textMuted}
            value={active.note ?? ''}
            onChangeText={(note) => updateActive((w, n) => ({ ...w, note: note || undefined, updatedAt: n }))}
            multiline
            maxLength={1000}
            style={{ minHeight: 60, color: c.text, backgroundColor: c.surface, borderRadius: radius.md, padding: space.md, fontSize: 15, borderColor: c.border, borderWidth: 0.5 }}
          />
          <Button kind="primary" title={t('workout.finish')} onPress={finish} testID="finish-workout-bottom" />
          <Button kind="danger" icon="trash" title={t('workout.discard')} onPress={discard} testID="discard-workout" />
        </ScrollView>
      </KeyboardAvoidingView>
      <RestTimer />
    </SafeAreaView>
  );
}
