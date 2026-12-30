import React, { useState } from 'react';
import { Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { live, remove, upsert, useStore } from '../store';
import { Button, Card, confirm, Field, H2, notify, Row, Screen, Txt } from '../ui';
import { useExerciseName } from '../ExercisePicker';
import { WorkoutEditor } from '../WorkoutEditor';
import { useTheme } from '../theme';
import { t } from '../i18n';
import { exerciseHistory } from '../logic/history';
import { estimate1RM } from '../logic/oneRm';
import { formatWeight } from '../logic/units';
import type { Session } from '../types';

const minutes = (s: Session) => Math.round(((s.endedAt ?? s.startedAt) - s.startedAt) / 60000);
const when = (ms: number) => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

export function HistoryScreen() {
  const nav = useNavigation<any>();
  const th = useTheme();
  const sessions = live(useStore((s) => s.data.sessions)).sort((a, b) => b.startedAt - a.startedAt);
  const name = useExerciseName();
  return (
    <Screen>
      {!sessions.length && <Txt muted>{t.history.empty}</Txt>}
      {sessions.map((s) => (
        <Pressable key={s.id} accessibilityRole="button" onPress={() => nav.navigate('Session', { id: s.id })}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
          <Card>
            <Txt style={{ fontSize: 18, fontWeight: '700' }}>{s.name}</Txt>
            <Txt muted>{when(s.startedAt)} · {t.history.min(minutes(s))} · {t.history.sets(s.exercises.reduce((n, e) => n + e.sets.filter((x) => x.completed).length, 0))}</Txt>
            <Txt style={{ fontSize: 14, marginTop: 4, color: th.muted }}>{s.exercises.map((e) => name(e.exerciseId)).join(', ')}</Txt>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

/** FR-21: view, edit and delete a past workout. Edits are a draft until saved. */
export function SessionScreen({ route }: { route: { params: { id: string } } }) {
  const nav = useNavigation<any>();
  const stored = useStore((s) => s.data.sessions.find((x) => x.id === route.params.id));
  const [draft, setDraft] = useState(stored);
  if (!stored || stored.deleted || !draft) return <Screen><Txt muted>{t.history.empty}</Txt></Screen>;

  const del = () => confirm(t.history.deleteQ, t.history.deleteMsg, t.common.delete, () => { remove('sessions', stored.id); nav.goBack(); });
  const save = () => { upsert('sessions', draft); notify(t.history.saved); nav.goBack(); };

  return (
    <Screen>
      <Field label={t.workout.name} value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} />
      <Txt muted style={{ marginBottom: 12 }}>{when(draft.startedAt)} · {t.history.min(minutes(draft))}</Txt>
      <WorkoutEditor session={draft} onChange={setDraft} />
      <Field label={t.workout.note} value={draft.note ?? ''} onChangeText={(note) => setDraft({ ...draft, note })} multiline />
      <Row>
        <Button variant="primary" label={t.common.save} onPress={save} style={{ flex: 1 }} />
        <Button variant="danger" label={t.common.delete} onPress={del} style={{ flex: 1 }} />
      </Row>
    </Screen>
  );
}

/** FR-22: every logged set of one exercise, newest first. */
export function ExerciseHistoryScreen({ route }: { route: { params: { exerciseId: string } } }) {
  const sessions = live(useStore((s) => s.data.sessions));
  const unit = useStore((s) => s.data.settings.unit);
  const name = useExerciseName();
  const hist = exerciseHistory(sessions, route.params.exerciseId);
  return (
    <Screen>
      <H2>{name(route.params.exerciseId)}</H2>
      {!hist.length && <Txt muted>{t.history.noneForExercise}</Txt>}
      {hist.map((h) => (
        <Card key={h.session.id}>
          <Txt style={{ fontWeight: '700' }}>{when(h.session.startedAt)}</Txt>
          {h.sets.map((s, i) => (
            <Txt key={s.id} style={{ fontSize: 15 }}>
              {t.workout.set} {i + 1}: {formatWeight(s.weight, unit)} {unit} × {s.reps}{s.completed ? '' : ` (${t.history.notCompleted})`} · {t.stats.e1rm} {formatWeight(estimate1RM(s.weight, s.reps), unit)}
            </Txt>
          ))}
          {h.note ? <Txt muted style={{ fontSize: 14 }}>{h.note}</Txt> : null}
        </Card>
      ))}
    </Screen>
  );
}
