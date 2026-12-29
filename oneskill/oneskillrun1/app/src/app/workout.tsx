import { router, Stack } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, Vibration, View } from 'react-native';
import { confirmDestructive, showDialog, showToast } from '../components/Dialog';
import { useTheme } from '../components/theme';
import { Button, Card, Field, P, Row, Screen } from '../components/ui';
import { WorkoutEditor } from '../components/WorkoutEditor';
import { templateFromSession, validateTemplateName } from '../core/templates';
import type { WorkoutSession } from '../core/types';
import { finishSession, formatClock } from '../core/workout';
import { t } from '../i18n';
import { commitFinishedSession, saveTemplate, setActive, updateActive, useStore } from '../state/store';
import { syncNow } from '../state/sync';
import { useNow } from '../lib/useNow';


function RestTimer({ endsAt, onDone }: { endsAt: number; onDone: () => void }) {
  const th = useTheme();
  const now = useNow(250);
  const left = Math.max(0, endsAt - now);
  useEffect(() => {
    if (left === 0) {
      if (Platform.OS !== 'web') Vibration.vibrate(400);
      const id = setTimeout(onDone, 4000);
      return () => clearTimeout(id);
    }
  }, [left === 0]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={[styles.rest, { backgroundColor: th.text }]} accessibilityLiveRegion="polite">
      <Text style={{ color: th.bg, fontSize: 18, fontWeight: '800', flex: 1 }} accessibilityLabel={left > 0 ? t('workout.restRemaining', { time: formatClock(left) }) : t('workout.restDone')}>
        {left > 0 ? `${t('workout.restTimer')} ${formatClock(left)}` : t('workout.restDone')}
      </Text>
      <Button compact variant="secondary" label={t('workout.restSkip')} onPress={onDone} />
    </View>
  );
}

export default function ActiveWorkout() {
  const th = useTheme();
  const active = useStore((s) => s.active);
  const sessions = useStore((s) => s.sessions);
  const unit = useStore((s) => s.settings.unit);
  const restSeconds = useStore((s) => s.settings.restTimerSeconds);
  const now = useNow(1000, !!active);
  const [restEnd, setRestEnd] = useState<number | null>(null);
  const [templateName, setTemplateName] = useState<string | null>(null);

  const onSetCompleted = useCallback(() => {
    if (restSeconds > 0) setRestEnd(Date.now() + restSeconds * 1000);
  }, [restSeconds]);

  if (!active) {
    return (
      <Screen>
        <Stack.Screen options={{ title: t('workout.title') }} />
        <P>{t('workout.noActive')}</P>
        <Button label={t('common.back')} onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const finish = async () => {
    const withValues = active.exercises.flatMap((e) => e.sets).filter((s) => s.reps != null || s.weightKg != null);
    const uncompleted = withValues.filter((s) => !s.completed);
    let session: WorkoutSession = active;
    if (withValues.length === 0) {
      if (await confirmDestructive(t('workout.finishTitle'), t('workout.finishEmpty'), t('workout.discard'))) {
        setActive(null);
        router.replace('/');
      }
      return;
    }
    if (uncompleted.length > 0) {
      const r = await showDialog(t('workout.finishTitle'), t('workout.finishUncompleted', { count: uncompleted.length }), [
        { label: t('workout.finishMarkAll'), value: 'all', variant: 'primary' },
        { label: t('workout.finishAnyway'), value: 'finish', variant: 'secondary' },
        { label: t('common.cancel'), value: 'cancel', variant: 'secondary' },
      ]);
      if (r !== 'all' && r !== 'finish') return;
      if (r === 'all') {
        session = {
          ...active,
          exercises: active.exercises.map((e) => ({
            ...e,
            sets: e.sets.map((s) => (s.reps != null || s.weightKg != null ? { ...s, completed: true } : s)),
          })),
        };
      }
    }
    const done = finishSession(session);
    commitFinishedSession(done);
    void syncNow();
    router.replace(`/session/${done.id}`);
  };

  const discard = async () => {
    if (await confirmDestructive(t('workout.discardTitle'), t('workout.discardMessage'), t('workout.discard'))) {
      setActive(null);
      router.replace('/');
    }
  };

  const saveAsTemplate = () => {
    if (templateName == null) return setTemplateName(active.name);
    if (validateTemplateName(templateName)) return;
    const tpl = templateFromSession(active, templateName);
    saveTemplate(tpl);
    setTemplateName(null);
    showToast(t('workout.templateSaved', { name: tpl.name }));
  };

  return (
    <View style={{ flex: 1, backgroundColor: th.bg }}>
      <Stack.Screen
        options={{
          title: formatClock(now - active.startedAt),
          headerRight: () => <Button compact variant="success" icon="flag" label={t('workout.finish')} onPress={finish} testID="finish-workout" />,
        }}
      />
      <Screen>
        <Text style={{ color: th.textMuted, fontSize: 15, marginBottom: 8 }} accessibilityLabel={`${t('workout.elapsed')}: ${formatClock(now - active.startedAt)}`}>
          {t('workout.elapsed')}: {formatClock(now - active.startedAt)}
        </Text>
        <WorkoutEditor session={active} update={updateActive} history={sessions} unit={unit} onSetCompleted={onSetCompleted} />
        <Card>
          {templateName != null && (
            <Field label={t('template.name')} value={templateName} onChangeText={setTemplateName} maxLength={60} autoFocus />
          )}
          <Row>
            <Button variant="secondary" icon="bookmark-outline" label={t('workout.saveAsTemplate')} onPress={saveAsTemplate} style={{ flex: 1 }} disabled={active.exercises.length === 0} />
            {templateName != null && <Button variant="ghost" label={t('common.cancel')} onPress={() => setTemplateName(null)} />}
          </Row>
        </Card>
        <Button variant="success" icon="flag" label={t('workout.finish')} onPress={finish} />
        <Button variant="ghost" icon="trash-outline" label={t('workout.discard')} onPress={discard} testID="discard-workout" />
        <View style={{ height: restEnd ? 80 : 0 }} />
      </Screen>
      {restEnd != null && <RestTimer endsAt={restEnd} onDone={() => setRestEnd(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  rest: { position: 'absolute', left: 12, right: 12, bottom: 16, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', alignItems: 'center' },
});
