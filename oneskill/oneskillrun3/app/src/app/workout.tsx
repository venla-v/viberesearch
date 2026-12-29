import { HomeFallback } from '../components/HomeFallback';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useDialogs } from '../components/Dialogs';
import { WorkoutEditor } from '../components/WorkoutEditor';
import { Button, Row, Screen, Txt } from '../components/ui';
import { countCompletedSets, countIncompleteSets, formatClock, templateFromWorkout } from '../core/workout';
import { formatTime, t } from '../i18n';
import { useSettings, useStore, useWorkouts } from '../state/store';
import { MIN_TOUCH, useTheme } from '../theme';
import { useNow } from '../hooks';

function Clock({ startedAt }: { startedAt: number }) {
  const th = useTheme();
  const now = useNow(1000);
  return (
    <Text style={{ color: th.text, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] }} accessibilityLabel={`${t('workout.elapsed')} ${formatClock(now - startedAt)}`}>
      {formatClock(now - startedAt)}
    </Text>
  );
}

/** FR-15: optional rest timer shown after a set is marked done. */
function RestTimer({ endsAt, onDone }: { endsAt: number; onDone: () => void }) {
  const th = useTheme();
  const now = useNow(250);
  const left = Math.max(0, endsAt - now);
  useEffect(() => {
    if (left === 0) onDone();
  }, [left, onDone]);
  return (
    <View style={[styles.rest, { backgroundColor: th.primary }]} accessibilityLiveRegion="polite">
      <Text style={{ color: th.onPrimary, fontSize: 20, fontWeight: '800', flex: 1 }}>
        {t('workout.restTimer')} {formatClock(left)}
      </Text>
      <Button title={t('workout.skipRest')} variant="secondary" compact onPress={onDone} />
    </View>
  );
}

export default function ActiveWorkout() {
  const th = useTheme();
  const active = useStore((s) => s.active);
  const updateActive = useStore((s) => s.updateActive);
  const finishActive = useStore((s) => s.finishActive);
  const discardActive = useStore((s) => s.discardActive);
  const put = useStore((s) => s.put);
  const history = useWorkouts();
  const settings = useSettings();
  const { confirm, prompt, toast } = useDialogs();
  const [restEndsAt, setRestEndsAt] = useState<number | null>(null);

  if (!active) {
    return (
      <Screen>
      <HomeFallback to={'/'} />
        <Txt variant="muted" style={{ marginBottom: 12 }}>{t('workout.noActive')}</Txt>
        <Button title={t('common.back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </Screen>
    );
  }

  const finish = async () => {
    const done = countCompletedSets(active);
    if (done === 0) {
      await confirm({ title: t('workout.finishTitle'), message: t('workout.finishNothingMsg'), confirmLabel: 'OK' });
      return;
    }
    const incomplete = countIncompleteSets(active);
    const message = [t('workout.finishMsg'), incomplete ? t('workout.finishIncompleteMsg', { n: incomplete }) : ''].filter(Boolean).join('\n\n');
    if (!(await confirm({ title: t('workout.finishTitle'), message, confirmLabel: t('workout.finish') }))) return;
    const saved = finishActive();
    if (saved) {
      toast(`✓ ${saved.name}`);
      router.replace(`/history/${saved.id}`);
    }
  };

  const discard = async () => {
    if (await confirm({ title: t('workout.discardTitle'), message: t('workout.discardMsg'), confirmLabel: t('workout.discard'), destructive: true })) {
      discardActive();
      if (router.canGoBack()) router.back();
      else router.replace('/');
    }
  };

  const saveTemplate = async () => {
    const name = await prompt({ title: t('workout.saveAsTemplate'), input: { label: t('template.name'), initial: active.name }, confirmLabel: t('common.save') });
    if (!name) return;
    const tpl = templateFromWorkout(active, name, Date.now());
    put('templates', tpl);
    if (!active.templateId) updateActive((w, now) => ({ ...w, templateId: tpl.id, updatedAt: now }));
    toast(t('workout.templateSaved', { name: tpl.name }));
  };

  return (
    <View style={{ flex: 1, backgroundColor: th.bg }}>
      <HomeFallback to={'/'} />
      <Stack.Screen
        options={{
          title: active.name,
          headerRight: () => <Button title={t('workout.finish')} variant="success" compact onPress={finish} style={{ marginRight: 8 }} />,
        }}
      />
      <Screen>
        <Row style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <View style={{ flex: 1 }}>
            <TextInput
              accessibilityLabel={t('workout.name')}
              value={active.name}
              onChangeText={(v) => updateActive((w, now) => ({ ...w, name: v, updatedAt: now }))}
              maxLength={60}
              style={{ color: th.text, fontSize: 20, fontWeight: '700', minHeight: MIN_TOUCH, borderBottomWidth: 1, borderColor: th.border }}
            />
            <Txt variant="small">{t('workout.startedAt', { time: formatTime(active.startedAt) })}</Txt>
          </View>
          <Clock startedAt={active.startedAt} />
        </Row>

        <WorkoutEditor
          workout={active}
          update={updateActive}
          history={history}
          mode="active"
          onSetCompleted={() => settings.restTimerEnabled && setRestEndsAt(Date.now() + settings.restTimerSeconds * 1000)}
        />

        <TextInput
          accessibilityLabel={t('workout.note')}
          placeholder={`${t('workout.note')}: ${t('workout.notePlaceholder')}`}
          placeholderTextColor={th.textMuted}
          value={active.note ?? ''}
          onChangeText={(v) => updateActive((w, now) => ({ ...w, note: v, updatedAt: now }))}
          multiline
          maxLength={1000}
          style={{ borderWidth: 1, borderColor: th.border, borderRadius: 10, minHeight: MIN_TOUCH, padding: 10, color: th.text, backgroundColor: th.card, marginVertical: 16, fontSize: 15 }}
        />

        <Button title={t('workout.finish')} variant="success" large onPress={finish} style={{ marginBottom: 10 }} />
        <Row>
          <Button title={t('workout.saveAsTemplate')} variant="secondary" onPress={saveTemplate} disabled={active.exercises.length === 0} style={{ flex: 1 }} />
          <Button title={t('workout.discard')} variant="danger" onPress={discard} style={{ flex: 1 }} />
        </Row>
        <View style={{ height: restEndsAt ? 80 : 0 }} />
      </Screen>
      {restEndsAt ? <RestTimer endsAt={restEndsAt} onDone={() => setRestEndsAt(null)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  rest: { position: 'absolute', left: 12, right: 12, bottom: 16, borderRadius: 14, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
});
