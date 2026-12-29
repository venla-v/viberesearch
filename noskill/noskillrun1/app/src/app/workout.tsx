import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';
import { formatDuration } from '../core/units';
import { elapsedSec } from '../core/workout';
import { formatTime, strings } from '../i18n';
import { actions, useStore } from '../store/store';
import { Body, Button, Card, Field, Gap, Screen, Small } from '../ui/components';
import { confirm } from '../ui/dialogs';
import { RestTimer, useRestTimer } from '../ui/RestTimer';
import { useTheme } from '../ui/theme';
import { showToast } from '../ui/toast';
import { NoteInput, WorkoutEditor } from '../ui/WorkoutEditor';

const s = strings.workout;

function Elapsed({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <Small>
      {`${s.elapsed}: ${formatDuration(elapsedSec({ startedAt } as never, now))} · ${strings.history.started} ${formatTime(startedAt)}`}
    </Small>
  );
}

export default function WorkoutScreen() {
  const active = useStore((st) => st.active);
  const unit = useStore((st) => st.settings.unit);
  const restSec = useStore((st) => st.settings.restTimerSec);
  const theme = useTheme();
  const rest = useRestTimer();
  const [templateName, setTemplateName] = useState<string | null>(null);
  const [showNote, setShowNote] = useState(false);

  if (!active) {
    return (
      <Screen>
        <Body>{s.notFound}</Body>
        <Gap />
        <Button label={strings.common.back} onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const finish = async () => {
    const incomplete = active.exercises.flatMap((e) => e.sets).filter((x) => !x.completed && (x.reps != null || x.weight != null)).length;
    const ok = await confirm({
      title: s.finishConfirmTitle,
      message: incomplete ? `${s.finishConfirm}\n\n${s.finishIncomplete(incomplete)}` : s.finishConfirm,
      confirmLabel: s.finish,
      cancelLabel: strings.common.cancel,
    });
    if (!ok) return;
    rest.stop();
    const done = actions.finishActive();
    showToast(s.saved);
    if (done) router.replace(`/history/${done.id}`);
  };

  const discard = async () => {
    const ok = await confirm({
      title: s.discardConfirmTitle,
      message: s.discardConfirm,
      confirmLabel: s.discard,
      cancelLabel: strings.common.cancel,
      destructive: true,
    });
    if (!ok) return;
    rest.stop();
    const w = actions.discardActive();
    if (w) showToast(s.discarded, () => actions.restoreActive(w));
    router.replace('/');
  };

  const saveTemplate = () => {
    const name = (templateName ?? '').trim();
    if (!name) return;
    actions.saveWorkoutAsTemplate(active, name);
    showToast(s.templateSaved(name));
    setTemplateName(null);
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: active.name,
          headerRight: () => (
            <Button testID="finish-workout" compact variant="success" label={s.finish} onPress={finish} style={{ marginRight: 8 }} />
          ),
        }}
      />
      <Screen footer={<RestTimer timer={rest} />}>
        <Card>
          <TextInput
            accessibilityLabel={s.name}
            value={active.name}
            onChangeText={(name) => actions.updateActive((w, c) => ({ ...w, name: name.slice(0, 80), updatedAt: c.now }))}
            style={{ color: theme.text, fontSize: 22, fontWeight: '700', minHeight: 44 }}
          />
          <Elapsed startedAt={active.startedAt} />
          {showNote || active.note ? (
            <View style={{ marginTop: 8 }}>
              <NoteInput
                label={s.workoutNote}
                value={active.note ?? ''}
                onChange={(note) => actions.updateActive((w, c) => ({ ...w, note, updatedAt: c.now }))}
              />
            </View>
          ) : (
            <Button compact variant="ghost" icon="chatbox-ellipses-outline" label={s.workoutNote} onPress={() => setShowNote(true)} style={{ alignSelf: 'flex-start' }} />
          )}
        </Card>

        <WorkoutEditor
          workout={active}
          update={actions.updateActive}
          unit={unit}
          live
          onSetCompleted={() => {
            if (restSec > 0) rest.start(restSec);
          }}
          onAddExercise={() => router.push('/exercises?mode=workout')}
        />

        <Gap />
        <Button testID="finish-workout-bottom" variant="success" icon="checkmark-done" label={s.finish} onPress={finish} />
        <Gap h={12} />
        {templateName === null ? (
          <Button variant="secondary" icon="bookmark-outline" label={s.saveAsTemplate} onPress={() => setTemplateName(active.name)} />
        ) : (
          <Card>
            <Field label={s.templateNamePrompt} value={templateName} onChangeText={setTemplateName} autoFocus onSubmitEditing={saveTemplate} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button label={strings.common.save} onPress={saveTemplate} disabled={!templateName.trim()} style={{ flex: 1 }} />
              <Button variant="secondary" label={strings.common.cancel} onPress={() => setTemplateName(null)} style={{ flex: 1 }} />
            </View>
          </Card>
        )}
        <Gap h={12} />
        <Button testID="discard-workout" variant="danger" icon="trash-outline" label={s.discard} onPress={discard} />
      </Screen>
    </>
  );
}
