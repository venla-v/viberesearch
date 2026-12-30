import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { confirm, notify } from '@/confirm';
import { durationMs, formatDuration, sessionToTemplate, unfinishedSetCount } from '@/core/workout';
import { t } from '@/i18n';
import { SessionEditor } from '@/session-editor';
import { useStore } from '@/store';
import { Button, Card, Input, Row, Screen, T } from '@/ui';

export default function ActiveWorkout() {
  const active = useStore((s) => s.active);
  const sessions = useStore((s) => s.sessions);
  const { updateActive, finishActive, discardActive, saveTemplate } = useStore.getState();
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  if (!active) {
    return (
      <Screen>
        <T>{t('No workout in progress.')}</T>
        <Button kind="primary" title={t('Back to start')} onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const finish = async () => {
    const open = unfinishedSetCount(active);
    if (open > 0 && !(await confirm(t('Finish workout?'), t('{n} set(s) not marked as completed will not be saved.', { n: open }), t('Finish')))) return;
    const done = finishActive();
    if (done) router.replace(`/session/${done.id}`);
  };

  const discard = async () => {
    if (await confirm(t('Discard workout?'), t('Nothing from this workout will be saved.'), t('Discard'))) {
      discardActive();
      router.replace('/');
    }
  };

  const saveAsTemplate = () => {
    saveTemplate(sessionToTemplate(active, active.name === 'Workout' ? t('My workout') : active.name));
    notify(t('Template saved'), t('You can find it on the Workout tab.'));
  };

  return (
    <Screen>
      <Card>
        <Input value={active.name} onChangeText={(name) => updateActive({ ...active, name, updatedAt: Date.now() })} accessibilityLabel={t('Workout name')} style={{ fontSize: 20, fontWeight: '700' }} />
        <T kind="secondary" accessibilityLiveRegion="polite">
          {t('Started {time} · {duration}', { time: new Date(active.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), duration: formatDuration(durationMs(active)) })}
        </T>
      </Card>

      {active.exercises.length === 0 && <T kind="secondary">{t('Add your first exercise to start logging sets.')}</T>}
      <SessionEditor session={active} history={sessions} onChange={updateActive} pickTarget="active" />

      <Input value={active.notes ?? ''} onChangeText={(notes) => updateActive({ ...active, notes, updatedAt: Date.now() })} placeholder={t('Workout note (optional)')} accessibilityLabel={t('Workout note')} multiline />

      <Button kind="primary" title={t('Finish workout')} onPress={finish} />
      <Row>
        {!active.templateId && active.exercises.length > 0 && <Button small title={t('Save as template')} onPress={saveAsTemplate} />}
        <Button small kind="danger" title={t('Discard workout')} onPress={discard} />
      </Row>
    </Screen>
  );
}
