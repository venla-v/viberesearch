import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { beatsPersonalBest, type LocalStore, type WorkoutDetail } from '@gym/core';
import { ActionSheet, type SheetAction } from '../../components/ActionSheet';
import { SetRow } from '../../components/SetRow';
import { Body, Button, Card, Empty, Field, H2, PromptModal, Row, Screen, UndoBar } from '../../components/ui';
import { useApp, useData } from '../../lib/AppContext';
import { fmtClock, fmtDate, fmtDuration, fmtSets, fmtShortDate, fmtTime } from '../../lib/format';
import { useTheme } from '../../lib/theme';

async function load(store: LocalStore, id: string) {
  const workout = await store.getWorkoutDetail(id);
  if (!workout) return null;
  const extras = await Promise.all(
    workout.exercises.map(async (e) => ({
      previous: await store.getPreviousPerformance(e.exerciseId, id),
      bests: await store.getPersonalBests(e.exerciseId, id),
    })),
  );
  return { workout, extras };
}

/** Active workout logging (FR-8..FR-20) and editing of past workouts (FR-21). */
export default function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const { mutate, settings } = useApp();
  const unit = settings.units;
  const { data } = useData((s) => load(s, id), [id]);
  const [now, setNow] = useState(() => Date.now());
  const [sheet, setSheet] = useState<{ title: string; actions: SheetAction[] } | null>(null);
  const [prompt, setPrompt] = useState<{ title: string; label: string; initial: string; onSubmit: (v: string) => void } | null>(null);
  const [undo, setUndo] = useState<{ message: string; setId: string } | null>(null);
  const [restEndsAt, setRestEndsAt] = useState<number | null>(null);
  const restNotified = useRef(false);

  const workout = data?.workout;
  const active = workout?.status === 'active';

  useEffect(() => {
    if (!active && restEndsAt === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active, restEndsAt]);

  useEffect(() => {
    if (restEndsAt !== null && now >= restEndsAt && !restNotified.current) {
      restNotified.current = true;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  }, [now, restEndsAt]);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(timer);
  }, [undo]);

  const onChangeSet = useCallback(
    (setId: string, patch: { reps?: number; weightKg?: number; completed?: boolean }) => {
      void mutate((s) => s.updateSet(setId, patch));
      if (patch.completed) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        if (active && settings.restTimerEnabled) {
          restNotified.current = false;
          setRestEndsAt(Date.now() + settings.restTimerSeconds * 1000);
          setNow(Date.now());
        }
      }
    },
    [mutate, active, settings.restTimerEnabled, settings.restTimerSeconds],
  );

  const onDeleteSet = useCallback(
    (setId: string) => {
      void mutate((s) => s.deleteSet(setId));
      setUndo({ message: t('workout.setDeleted'), setId });
    },
    [mutate, t],
  );

  if (data === null) return <Screen><Empty title={t('workout.notFound')} /></Screen>;
  if (!workout) return null;

  const exerciseMenu = (index: number) => {
    const e = workout.exercises[index]!;
    const ids = workout.exercises.map((x) => x.id);
    const swap = (j: number) => {
      [ids[index], ids[j]] = [ids[j]!, ids[index]!];
      void mutate((s) => s.reorderWorkoutExercises(ids));
    };
    setSheet({
      title: e.exercise.name,
      actions: [
        { label: t('common.moveUp'), disabled: index === 0, onPress: () => swap(index - 1) },
        { label: t('common.moveDown'), disabled: index === workout.exercises.length - 1, onPress: () => swap(index + 1) },
        {
          label: e.notes ? t('workout.editNote') : t('workout.addNote'),
          onPress: () =>
            setPrompt({
              title: e.exercise.name,
              label: t('workout.note'),
              initial: e.notes ?? '',
              onSubmit: (v) => void mutate((s) => s.updateWorkoutExerciseNotes(e.id, v)),
            }),
        },
        { label: t('workout.viewHistory'), onPress: () => router.push(`/exercise/${e.exerciseId}`) },
        {
          label: t('workout.removeExercise'),
          destructive: true,
          onPress: () =>
            Alert.alert(t('workout.removeExerciseTitle'), t('workout.removeExerciseBody', { name: e.exercise.name }), [
              { text: t('common.cancel'), style: 'cancel' },
              { text: t('common.remove'), style: 'destructive', onPress: () => mutate((s) => s.removeWorkoutExercise(e.id)) },
            ]),
        },
      ],
    });
  };

  const afterFinish = () => {
    if (workout.templateId === null && workout.exercises.length > 0) {
      Alert.alert(t('workout.saveAsTemplateTitle'), t('workout.saveAsTemplateBody'), [
        { text: t('common.no'), style: 'cancel', onPress: () => router.back() },
        {
          text: t('common.yes'),
          onPress: () =>
            setPrompt({
              title: t('workout.saveAsTemplateTitle'),
              label: t('template.name'),
              initial: workout.name,
              onSubmit: async (name) => {
                if (name.trim()) await mutate((s) => s.saveWorkoutAsTemplate(workout.id, name));
                router.back();
              },
            }),
        },
      ]);
    } else router.back();
  };

  const finish = async () => {
    const finishWith = async (mode: 'keep' | 'complete' | 'remove') => {
      await mutate((s) => s.finishWorkout(workout.id, mode));
      setRestEndsAt(null);
      afterFinish();
    };
    const uncompleted = workout.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.completed).length, 0);
    if (uncompleted > 0) {
      setSheet({
        title: t('workout.uncompletedTitle', { count: uncompleted }),
        actions: [
          { label: t('workout.markAllDone'), onPress: () => void finishWith('complete') },
          { label: t('workout.removeUnfinished'), destructive: true, onPress: () => void finishWith('remove') },
        ],
      });
    } else {
      Alert.alert(t('workout.finishTitle'), t('workout.finishBody'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('workout.finish'), onPress: () => void finishWith('keep') },
      ]);
    }
  };

  const discardOrDelete = () =>
    Alert.alert(active ? t('workout.discardTitle') : t('workout.deleteTitle'), active ? t('workout.discardBody') : t('workout.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: active ? t('workout.discard') : t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          await mutate((s) => s.deleteWorkout(workout.id));
          router.back();
        },
      },
    ]);

  const restLeft = restEndsAt !== null ? restEndsAt - now : null;

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: workout.name,
          headerRight: active ? () => <Button title={t('workout.finish')} variant="ghost" onPress={finish} /> : undefined,
        }}
      />
      <Screen>
        <Card>
          <WorkoutTitle workout={workout} onRename={() => setPrompt({ title: t('workout.rename'), label: t('workout.name'), initial: workout.name, onSubmit: (v) => v.trim() && void mutate((s) => s.updateWorkout(workout.id, { name: v })) })} />
          {active ? (
            <Text accessibilityRole="timer" accessibilityLabel={t('workout.elapsedA11y', { time: fmtDuration(now - workout.startedAt) })} style={{ color: theme.text, fontSize: 32, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
              {fmtClock(now - workout.startedAt)}
            </Text>
          ) : (
            <Body muted>
              {fmtDate(workout.startedAt)} · {fmtTime(workout.startedAt)}–{workout.endedAt ? fmtTime(workout.endedAt) : ''} · {fmtDuration((workout.endedAt ?? workout.startedAt) - workout.startedAt)}
            </Body>
          )}
        </Card>

        {workout.exercises.length === 0 ? <Empty title={t('workout.noExercises')} hint={t('workout.noExercisesHint')} /> : null}

        {workout.exercises.map((e, i) => {
          const extra = data.extras[i];
          const prev = extra?.previous;
          return (
            <Card key={e.id}>
              <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                <View style={{ flex: 1 }}>
                  <H2>{e.exercise.name}</H2>
                </View>
                <Button title="⋯" variant="secondary" accessibilityLabel={t('workout.exerciseOptions', { name: e.exercise.name })} onPress={() => exerciseMenu(i)} />
              </Row>
              <Body muted>
                {prev ? t('workout.lastTime', { date: fmtShortDate(prev.startedAt), sets: fmtSets(prev.sets, unit) }) : t('workout.firstTime')}
              </Body>
              {e.notes ? <Body style={{ fontStyle: 'italic' }}>📝 {e.notes}</Body> : null}
              <Row style={{ flexWrap: 'nowrap', paddingHorizontal: 4 }} >
                <Text style={{ width: 22, color: theme.textMuted, fontSize: 13 }} importantForAccessibility="no">#</Text>
                <Text style={{ width: 64, color: theme.textMuted, fontSize: 13 }} importantForAccessibility="no">{t('workout.prev')}</Text>
                <Text style={{ flex: 1, color: theme.textMuted, fontSize: 13, textAlign: 'center' }} importantForAccessibility="no">{unit}</Text>
                <Text style={{ flex: 0.8, color: theme.textMuted, fontSize: 13, textAlign: 'center' }} importantForAccessibility="no">{t('workout.reps')}</Text>
                <View style={{ width: 56 }} />
              </Row>
              {e.sets.map((s, j) => (
                <SetRow
                  key={s.id}
                  set={s}
                  index={j}
                  unit={unit}
                  previous={prev?.sets[j]}
                  records={s.completed ? beatsPersonalBest(s, extra?.bests ?? null) : []}
                  onChange={onChangeSet}
                  onDelete={onDeleteSet}
                />
              ))}
              <Button title={t('workout.addSet')} variant="secondary" icon="＋" onPress={() => mutate((s) => s.addSet(e.id))} />
            </Card>
          );
        })}

        <Button large title={t('workout.addExercise')} icon="＋" onPress={() => router.push({ pathname: '/exercise-picker', params: { target: 'workout', id: workout.id } })} />

        <Field
          label={t('workout.workoutNotes')}
          defaultValue={workout.notes ?? ''}
          multiline
          style={{ minHeight: 80, textAlignVertical: 'top', paddingTop: 10 }}
          onEndEditing={(ev) => {
            const v = ev.nativeEvent.text.trim();
            if (v !== (workout.notes ?? '')) void mutate((s) => s.updateWorkout(workout.id, { notes: v || null }));
          }}
        />

        {active ? <Button large title={t('workout.finish')} variant="primary" onPress={finish} /> : null}
        {!active && workout.exercises.length ? (
          <Button
            title={t('workout.saveAsTemplateTitle')}
            variant="secondary"
            onPress={() =>
              setPrompt({
                title: t('workout.saveAsTemplateTitle'),
                label: t('template.name'),
                initial: workout.name,
                onSubmit: (name) => name.trim() && void mutate((s) => s.saveWorkoutAsTemplate(workout.id, name)).then(() => Alert.alert(t('workout.templateSaved'))),
              })
            }
          />
        ) : null}
        <Button title={active ? t('workout.discard') : t('workout.deleteWorkout')} variant="danger" onPress={discardOrDelete} />
        {restLeft !== null ? <View style={{ height: 80 }} /> : null}
      </Screen>

      {restLeft !== null ? (
        <View accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 12, right: 12, bottom: 24, borderRadius: 14, padding: 12, backgroundColor: restLeft > 0 ? theme.primary : theme.success, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ flex: 1, color: restLeft > 0 ? theme.onPrimary : theme.onSuccess, fontSize: 20, fontWeight: '800' }}>
            {restLeft > 0 ? t('workout.rest', { time: fmtClock(restLeft) }) : t('workout.restDone')}
          </Text>
          {restLeft > 0 ? <Button title="+30s" variant="secondary" onPress={() => setRestEndsAt((r) => (r ?? Date.now()) + 30000)} accessibilityLabel={t('workout.restAdd')} /> : null}
          <Button title={restLeft > 0 ? t('workout.restSkip') : t('common.dismiss')} variant="secondary" onPress={() => setRestEndsAt(null)} />
        </View>
      ) : null}

      <UndoBar
        message={undo?.message ?? null}
        onUndo={() => {
          if (undo) void mutate((s) => s.restoreSet(undo.setId));
          setUndo(null);
        }}
        onDismiss={() => setUndo(null)}
      />
      <ActionSheet visible={sheet !== null} title={sheet?.title} actions={sheet?.actions ?? []} onClose={() => setSheet(null)} />
      <PromptModal
        visible={prompt !== null}
        title={prompt?.title ?? ''}
        label={prompt?.label ?? ''}
        initial={prompt?.initial ?? ''}
        confirmLabel={t('common.save')}
        onCancel={() => setPrompt(null)}
        onSubmit={(v) => {
          const p = prompt;
          setPrompt(null);
          p?.onSubmit(v);
        }}
      />
    </View>
  );
}

function WorkoutTitle({ workout, onRename }: { workout: WorkoutDetail; onRename: () => void }) {
  const { t } = useTranslation();
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <H2>{workout.name}</H2>
      <Button title={t('workout.rename')} variant="ghost" onPress={onRename} />
    </Row>
  );
}
