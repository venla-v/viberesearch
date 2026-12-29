// The active workout screen (FR-7..FR-16). Every edit is persisted
// immediately, so closing the app or a crash never loses logged sets and the
// workout can be resumed (FR-13, NFR-13).

import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { useNow } from '../hooks/useNow';
import { Pressable, StyleSheet, View } from 'react-native';
import { useDialog } from '../components/Dialog';
import { WorkoutEditor } from '../components/WorkoutEditor';
import { Button, EmptyState, Row, Screen, T } from '../components/ui';
import {
  completedSetCount,
  formatClock,
  formatDuration,
  incompleteSetCount,
  renameWorkout,
  setWorkoutNote,
  workoutDurationMs,
} from '../core/workout';
import { t } from '../i18n';
import { discardActive, finishActive, saveWorkoutAsTemplate, updateActive } from '../store/actions';
import { useAppState } from '../store/store';
import { radius, spacing, useTheme } from '../theme/theme';

export default function WorkoutScreen() {
  const active = useAppState((d) => d.active);
  const settings = useAppState((d) => d.settings);
  const dialog = useDialog();
  const c = useTheme();
  const now = useNow(1000);
  const [restEndsAt, setRestEndsAt] = useState<number | null>(null);

  if (!active) {
    return (
      <Screen>
        <EmptyState
          text={t('workout.noActive')}
          action={<Button label={t('workout.goHome')} onPress={() => router.replace('/')} />}
        />
      </Screen>
    );
  }

  const restLeft = restEndsAt ? Math.max(0, restEndsAt - now) : 0;

  async function rename() {
    const name = await dialog.prompt({
      title: t('workout.workoutName'),
      label: t('common.name'),
      defaultValue: active!.name,
    });
    if (name?.trim()) updateActive((w, at) => renameWorkout(w, name.trim(), at));
  }

  async function editNote() {
    const note = await dialog.prompt({
      title: t('workout.workoutNote'),
      label: t('common.note'),
      defaultValue: active!.note ?? '',
    });
    if (note !== null) updateActive((w, at) => setWorkoutNote(w, note.trim(), at));
  }

  async function discard() {
    const ok = await dialog.confirm({
      title: t('workout.discardTitle'),
      message: t('workout.discardMessage'),
      confirmLabel: t('common.delete'),
      destructive: true,
    });
    if (ok) {
      discardActive();
      router.replace('/');
    }
  }

  async function saveTemplate() {
    const name = await dialog.prompt({
      title: t('workout.saveAsTemplate'),
      label: t('workout.templateName'),
      defaultValue: active!.name,
    });
    if (name === null) return;
    const tpl = saveWorkoutAsTemplate(active!, name);
    await dialog.alert({ title: t('workout.templateSaved', { name: tpl.name }) });
  }

  async function finish() {
    const w = active!;
    if (completedSetCount(w) === 0) {
      const choice = await dialog.choose({
        title: t('workout.emptyWorkoutTitle'),
        message: t('workout.emptyWorkoutMessage'),
        cancelValue: 'cancel' as const,
        buttons: [
          { label: t('common.cancel'), value: 'cancel' as const, variant: 'secondary' },
          { label: t('workout.discard'), value: 'discard' as const, variant: 'danger' },
        ],
      });
      if (choice === 'discard') {
        discardActive();
        router.replace('/');
      }
      return;
    }
    const incomplete = incompleteSetCount(w);
    let policy: 'drop' | 'complete' | 'keep' = 'drop';
    if (incomplete > 0) {
      const choice = await dialog.choose({
        title: t('workout.finishTitle'),
        message: t('workout.finishIncomplete', { count: incomplete }),
        cancelValue: 'cancel' as const,
        buttons: [
          { label: t('workout.completeAllAndFinish'), value: 'complete' as const, variant: 'success' },
          { label: t('workout.dropAndFinish'), value: 'drop' as const, variant: 'primary' },
          { label: t('common.cancel'), value: 'cancel' as const, variant: 'secondary' },
        ],
      });
      if (choice === 'cancel') return;
      policy = choice;
    } else {
      const ok = await dialog.confirm({ title: t('workout.finishTitle'), confirmLabel: t('workout.finishNow') });
      if (!ok) return;
    }
    const finished = finishActive(policy);
    if (!finished) return;
    router.replace({ pathname: '/past/[id]', params: { id: finished.id, justFinished: '1' } });
    void dialog.alert({
      title: t('workout.finishedTitle'),
      message: t('workout.finishedMessage', {
        sets: completedSetCount(finished),
        duration: formatDuration(workoutDurationMs(finished)),
      }),
    });
  }

  return (
    <>
      <Stack.Screen options={{ title: active.name }} />
      <Screen
        footer={
          <View style={styles.footer}>
            {restEndsAt && restLeft > 0 ? (
              <View
                style={[styles.rest, { backgroundColor: c.primarySoft }]}
                accessibilityLiveRegion="polite"
                accessibilityLabel={`${t('workout.restTimer')} ${formatClock(restLeft)}`}
              >
                <T variant="heading">{`${t('workout.restTimer')} ${formatClock(restLeft)}`}</T>
                <Row>
                  <Button
                    compact
                    variant="secondary"
                    label={t('workout.restAdd')}
                    onPress={() => setRestEndsAt((r) => (r ?? Date.now()) + 30000)}
                  />
                  <Button
                    compact
                    variant="secondary"
                    label={t('workout.restSkip')}
                    onPress={() => setRestEndsAt(null)}
                  />
                </Row>
              </View>
            ) : restEndsAt ? (
              <Pressable
                onPress={() => setRestEndsAt(null)}
                style={[styles.rest, { backgroundColor: c.successSoft }]}
                accessibilityLiveRegion="polite"
              >
                <T variant="label" color={c.text}>
                  {t('workout.restDone')}
                </T>
              </Pressable>
            ) : null}
            <Button
              label={t('workout.finish')}
              icon="check"
              variant="success"
              onPress={finish}
              testID="finish-workout"
            />
          </View>
        }
      >
        <Pressable
          onPress={rename}
          accessibilityRole="button"
          accessibilityLabel={`${t('workout.workoutName')}: ${active.name}. ${t('common.edit')}`}
        >
          <T variant="small">{t('workout.elapsed')}</T>
          <T variant="big" accessibilityRole="timer">
            {formatClock(workoutDurationMs(active, now))}
          </T>
        </Pressable>
        {active.note ? <T variant="small">{`${t('common.note')}: ${active.note}`}</T> : null}

        <WorkoutEditor
          workout={active}
          onUpdate={updateActive}
          onAddExercise={() => router.push({ pathname: '/exercises', params: { target: 'active' } })}
          onSetCompleted={() => {
            if (settings.restTimerEnabled) setRestEndsAt(Date.now() + settings.restTimerSeconds * 1000);
          }}
        />

        <Row style={styles.wrap}>
          <Button
            compact
            variant="secondary"
            icon="note"
            label={active.note ? t('workout.workoutNote') : t('workout.addNote')}
            onPress={editNote}
          />
          <Button compact variant="secondary" icon="edit" label={t('workout.workoutName')} onPress={rename} />
          <Button compact variant="secondary" icon="copy" label={t('workout.saveAsTemplate')} onPress={saveTemplate} />
        </Row>
        <Button variant="ghost" icon="trash" label={t('workout.discard')} onPress={discard} />
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  footer: { gap: spacing.sm },
  rest: {
    borderRadius: radius.md,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  wrap: { flexWrap: 'wrap' },
});
