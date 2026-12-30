import { router, useLocalSearchParams } from 'expo-router';

import { confirm } from '@/confirm';
import { durationMs, formatDuration } from '@/core/workout';
import { t } from '@/i18n';
import { SessionEditor } from '@/session-editor';
import { useStore } from '@/store';
import { Button, Card, Input, Screen, T } from '@/ui';

// View and edit a finished workout (FR-21). Changes save immediately.
export default function PastWorkout() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessions = useStore((s) => s.sessions);
  const session = sessions.find((s) => s.id === id && !s.deleted);
  const { saveSession, deleteSession } = useStore.getState();

  if (!session) return <Screen><T>{t('This workout was deleted.')}</T><Button title={t('Back to history')} onPress={() => router.replace('/history')} /></Screen>;

  const remove = async () => {
    if (!(await confirm(t('Delete workout?'), t('This removes it from history and statistics.')))) return;
    deleteSession(session.id);
    router.replace('/history');
  };

  return (
    <Screen>
      <Card>
        <Input value={session.name} onChangeText={(name) => saveSession({ ...session, name })} accessibilityLabel={t('Workout name')} style={{ fontSize: 20, fontWeight: '700' }} />
        <T kind="secondary">{new Date(session.startedAt).toLocaleString()} · {formatDuration(durationMs(session))}</T>
      </Card>
      <SessionEditor session={session} history={sessions.filter((s) => s.id !== session.id)} onChange={saveSession} pickTarget={`session:${session.id}`} />
      <Input value={session.notes ?? ''} onChangeText={(notes) => saveSession({ ...session, notes })} placeholder={t('Workout note (optional)')} accessibilityLabel={t('Workout note')} multiline />
      <Button kind="danger" title={t('Delete workout')} onPress={remove} />
    </Screen>
  );
}
