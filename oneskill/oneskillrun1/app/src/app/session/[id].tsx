import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { confirmDestructive, showToast } from '../../components/Dialog';
import { useTheme } from '../../components/theme';
import { Button, Card, H2, Notice, P, Row, Screen } from '../../components/ui';
import { WorkoutEditor } from '../../components/WorkoutEditor';
import { templateFromSession } from '../../core/templates';
import type { WorkoutSession } from '../../core/types';
import { formatWeight } from '../../core/units';
import { countCompletedSets, formatDuration, sessionDurationMs } from '../../core/workout';
import { formatDateTime, formatTime, t } from '../../i18n';
import { deleteSession, saveTemplate, updateSession, useExercises, useStore } from '../../state/store';

export default function SessionDetail() {
  const th = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useStore((s) => s.sessions.find((x) => x.id === id && !x.deleted));
  const sessions = useStore((s) => s.sessions);
  const unit = useStore((s) => s.settings.unit);
  const { byId } = useExercises();
  const [editing, setEditing] = useState(false);
  const update = useCallback((fn: (s: WorkoutSession) => WorkoutSession) => updateSession(fn, id), [id]);

  if (!session || session.endedAt == null) {
    return (
      <Screen>
        <P>{t('history.notFound')}</P>
      </Screen>
    );
  }

  const remove = async () => {
    if (await confirmDestructive(t('history.deleteTitle'), t('history.deleteMessage'), t('common.delete'))) {
      deleteSession(session.id);
      router.back();
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: session.name }} />
      <Card>
        <H2>{session.name}</H2>
        <P>
          {t('history.started')}: {formatDateTime(session.startedAt)}
        </P>
        <P>
          {t('history.ended')}: {formatTime(session.endedAt)}
        </P>
        <P>
          {t('history.duration')}: {formatDuration(sessionDurationMs(session))} · {t('history.sets', { count: countCompletedSets(session) })}
        </P>
        {session.note && !editing ? <P style={{ marginTop: 6, fontStyle: 'italic' }}>{session.note}</P> : null}
      </Card>

      {editing ? (
        <>
          <Notice icon="create-outline">{t('history.editing')}</Notice>
          <WorkoutEditor session={session} update={update} history={sessions} unit={unit} />
          <Button icon="checkmark" label={t('common.done')} onPress={() => setEditing(false)} />
        </>
      ) : (
        <>
          {session.exercises.map((ex) => {
            const name = byId.get(ex.exerciseId)?.name ?? t('common.unknownExercise');
            return (
              <Card key={ex.id}>
                <Text accessibilityRole="header" style={{ color: th.text, fontSize: 18, fontWeight: '700', marginBottom: 4 }}>
                  {name}
                </Text>
                {ex.sets.map((s, i) => (
                  <Row key={s.id} style={{ paddingVertical: 3 }}>
                    <Text style={{ color: th.text, fontSize: 16, width: 70 }}>{t('workout.setLabel', { n: i + 1 })}</Text>
                    <Text style={{ color: th.text, fontSize: 16, flex: 1 }}>
                      {formatWeight(s.weightKg, unit)} × {s.reps ?? '–'}
                    </Text>
                    <Text style={{ color: s.completed ? th.success : th.textMuted, fontSize: 15, fontWeight: '600' }}>
                      {s.completed ? `✓ ${t('common.done')}` : '–'}
                    </Text>
                  </Row>
                ))}
                {ex.note ? <P muted style={{ marginTop: 4, fontStyle: 'italic' }}>{ex.note}</P> : null}
                <Button compact variant="ghost" label={t('exercises.historyTitle')} onPress={() => router.push(`/exercise/${ex.exerciseId}`)} accessibilityLabel={`${t('exercises.historyTitle')}: ${name}`} />
              </Card>
            );
          })}
          <Button icon="create-outline" variant="secondary" label={t('common.edit')} onPress={() => setEditing(true)} testID="edit-session" />
          <Button
            icon="bookmark-outline"
            variant="secondary"
            label={t('workout.saveAsTemplate')}
            onPress={() => {
              const tpl = templateFromSession(session, session.name);
              saveTemplate(tpl);
              showToast(t('workout.templateSaved', { name: tpl.name }));
            }}
          />
          <Button icon="trash-outline" variant="ghost" label={t('common.delete')} onPress={remove} />
        </>
      )}
      <View style={{ height: 24 }} />
    </Screen>
  );
}
