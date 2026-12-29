import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { confirm, notify, prompt } from '../../components/Dialog';
import { Banner, Body, Button, Card, Field, H1, Muted, Row, Screen } from '../../components/ui';
import { WorkoutEditor } from '../../components/WorkoutEditor';
import { isCountable, summarizeSets } from '../../core/history';
import { estimate1RM } from '../../core/oneRm';
import { dateKeyToTime, timeToDateKey } from '../../core/stats';
import type { Session } from '../../core/types';
import { formatWeight } from '../../core/units';
import { cleanUp, durationMs, formatDuration, workoutToTemplate } from '../../core/workout';
import { formatDateTime, t } from '../../i18n';
import { useExerciseName, useUnit } from '../../lib/hooks';
import { useData } from '../../store/data';
import { space, useTheme } from '../../theme';

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function EditSession({ session, onDone }: { session: Session; onDone: () => void }) {
  const [draft, setDraft] = useState<Session>(session);
  const d = new Date(session.startedAt);
  const [date, setDate] = useState(timeToDateKey(session.startedAt));
  const [time, setTime] = useState(`${pad(d.getHours())}:${pad(d.getMinutes())}`);
  const [minutes, setMinutes] = useState(String(Math.round(durationMs(session) / 60000)));
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const tm = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
    const mins = Number(minutes);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date.trim()) || !tm || !Number.isFinite(mins) || mins < 0 || Number(tm[1]) > 23 || Number(tm[2]) > 59) {
      setError(t('history.invalidDate'));
      return;
    }
    const day = new Date(dateKeyToTime(date.trim()));
    day.setHours(Number(tm[1]), Number(tm[2]), 0, 0);
    if (Number.isNaN(day.getTime())) {
      setError(t('history.invalidDate'));
      return;
    }
    const startedAt = day.getTime();
    useData.getState().saveSession({ ...cleanUp(draft), name: draft.name.trim() || session.name, startedAt, endedAt: startedAt + Math.round(mins) * 60000 });
    onDone();
  };

  return (
    <View style={{ gap: space.lg }}>
      <Card>
        <Field label={t('workout.name')} value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} />
        <Row style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <View style={{ flex: 1, minWidth: 140 }}>
            <Field label={t('history.date')} value={date} onChangeText={setDate} />
          </View>
          <View style={{ flex: 1, minWidth: 100 }}>
            <Field label={t('history.startTime')} value={time} onChangeText={setTime} />
          </View>
          <View style={{ flex: 1, minWidth: 100 }}>
            <Field label={t('history.durationMin')} value={minutes} onChangeText={setMinutes} keyboardType="number-pad" inputMode="numeric" />
          </View>
        </Row>
        {error ? <Banner kind="error">{error}</Banner> : null}
      </Card>
      <WorkoutEditor<Session> mode="edit" workout={draft} onChange={(fn) => setDraft((w) => fn(w))} excludeSessionId={session.id} before={session.startedAt} />
      <Field label={t('workout.note')} value={draft.note ?? ''} onChangeText={(note) => setDraft({ ...draft, note })} multiline style={{ minHeight: 72, paddingTop: 10 }} />
      <Button icon="save-outline" title={t('common.save')} onPress={save} />
      <Button kind="secondary" title={t('common.cancel')} onPress={onDone} />
    </View>
  );
}

export default function SessionScreen() {
  const { id, finished } = useLocalSearchParams<{ id: string; finished?: string }>();
  const router = useRouter();
  const th = useTheme();
  const unit = useUnit();
  const name = useExerciseName();
  const session = useData((s) => s.sessions[id]);
  const [editing, setEditing] = useState(false);

  if (!session || session.deleted) {
    return (
      <Screen>
        <Muted>{t('history.notFound')}</Muted>
        <Button title={t('common.back')} onPress={() => router.replace('/history')} />
      </Screen>
    );
  }

  if (editing) {
    return (
      <Screen>
        <Stack.Screen options={{ title: t('history.edit') }} />
        <EditSession session={session} onDone={() => setEditing(false)} />
      </Screen>
    );
  }

  const allSets = session.exercises.flatMap((e) => e.sets.filter(isCountable));
  const totals = summarizeSets(allSets);

  return (
    <Screen>
      <Stack.Screen options={{ title: session.name }} />
      {finished ? <Banner kind="success">{t('workout.finishConfirm')}</Banner> : null}
      <View style={{ gap: 4 }}>
        <H1>{session.name}</H1>
        <Muted>{formatDateTime(session.startedAt)}</Muted>
      </View>
      <Row style={{ justifyContent: 'space-around' }}>
        {[
          [t('history.duration'), formatDuration(durationMs(session))],
          [t('history.totalSets'), String(allSets.length)],
          [t('stats.reps'), String(totals.totalReps)],
          [t('history.volume'), formatWeight(totals.volumeKg, unit, true, 0)],
        ].map(([label, value]) => (
          <View key={label} style={{ alignItems: 'center' }} accessible accessibilityLabel={`${label}: ${value}`}>
            <Text style={{ color: th.text, fontSize: 20, fontWeight: '700' }}>{value}</Text>
            <Muted>{label}</Muted>
          </View>
        ))}
      </Row>
      {session.note ? <Body style={{ fontStyle: 'italic' }}>“{session.note}”</Body> : null}
      {session.exercises.map((e) => (
        <Card key={e.id} style={{ gap: 6 }}>
          <Text
            accessibilityRole="link"
            onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: e.exerciseId } })}
            style={{ color: th.primary, fontSize: 18, fontWeight: '700' }}
          >
            {name(e.exerciseId)}
          </Text>
          {e.note ? <Muted>“{e.note}”</Muted> : null}
          {e.sets.map((s, i) => {
            const e1 = estimate1RM(s.weightKg ?? 0, s.reps ?? 0);
            return (
              <Row key={s.id} style={{ justifyContent: 'space-between' }}>
                <Body style={!s.completed ? { color: th.muted } : undefined}>
                  {t('workout.set')} {i + 1}: {formatWeight(s.weightKg, unit)} × {s.reps ?? '–'}
                  {!s.completed ? ' (–)' : ''}
                </Body>
                {e1 && s.completed ? <Muted>{`${t('history.e1rm')} ${formatWeight(e1, unit, true, 1)}`}</Muted> : null}
              </Row>
            );
          })}
        </Card>
      ))}
      <Button icon="create-outline" title={t('history.edit')} onPress={() => setEditing(true)} />
      <Button
        kind="secondary"
        icon="save-outline"
        title={t('workout.saveAsTemplate')}
        onPress={async () => {
          const n = await prompt(t('workout.saveAsTemplate'), t('workout.templateName'), session.name);
          if (!n?.trim()) return;
          useData.getState().saveTemplate(workoutToTemplate(session, n, Date.now()));
          await notify(t('workout.templateSaved'));
        }}
      />
      <Button
        kind="danger"
        icon="trash-outline"
        title={t('common.delete')}
        onPress={async () => {
          if (await confirm(t('history.deleteConfirmTitle'), t('history.deleteConfirm'), t('common.delete'))) {
            useData.getState().deleteSession(session.id);
            router.replace('/history');
          }
        }}
      />
    </Screen>
  );
}
