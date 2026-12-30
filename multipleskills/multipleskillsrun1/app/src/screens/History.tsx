import React, { useState } from 'react';
import { Pressable } from 'react-native';
import { useStore } from '../store';
import { useNav } from '../nav';
import { useTheme } from '../theme';
import { toDisplay } from '../logic/units';
import { e1rm } from '../logic/e1rm';
import type { Workout } from '../logic/types';
import { Button, Card, confirm, fmtDate, fmtDuration, Row, Screen, Txt } from '../ui';
import { WorkoutEditor } from '../WorkoutEditor';

export function HistoryList() {
  const { workouts, exerciseName } = useStore();
  const nav = useNav();
  const t = useTheme();
  return (
    <Screen title="History">
      {!workouts.length && <Txt muted>Finished workouts appear here.</Txt>}
      {workouts.map((w) => (
        <Pressable key={w.id} onPress={() => nav.push('workoutDetail', { id: w.id })} accessibilityRole="button"
          accessibilityLabel={`Workout on ${fmtDate(w.startedAt)}, ${fmtDuration(w.endedAt! - w.startedAt)}`}
          style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt h={2}>{fmtDate(w.startedAt)}</Txt>
              <Txt muted>{fmtDuration(w.endedAt! - w.startedAt)}</Txt>
            </Row>
            <Txt muted>{w.exercises.map((e) => exerciseName(e.exerciseId)).join(', ') || 'No exercises'}</Txt>
            <Txt style={{ color: t.accent, fontWeight: '600' }}>View ›</Txt>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

export function WorkoutDetail({ id }: { id: string }) {
  const { data, exerciseName, unit, upsert, remove } = useStore();
  const nav = useNav();
  const t = useTheme();
  const w = data.workouts.find((x) => x.id === id && !x.deleted);
  const [draft, setDraft] = useState<Workout | null>(null);
  if (!w) return <Screen title="Workout"><Txt muted>This workout was deleted.</Txt></Screen>;

  if (draft) return (
    <Screen title="Edit workout">
      <WorkoutEditor workout={draft} onChange={setDraft} />
      <Button title="Save changes" onPress={() => { upsert('workouts', draft); setDraft(null); }} />
      <Button kind="ghost" title="Cancel" onPress={() => setDraft(null)} />
    </Screen>
  );

  return (
    <Screen title={fmtDate(w.startedAt)}>
      <Txt muted>
        {new Date(w.startedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}–
        {new Date(w.endedAt!).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} · {fmtDuration(w.endedAt! - w.startedAt)}
      </Txt>
      {w.notes ? <Txt>Note: {w.notes}</Txt> : null}
      {w.exercises.map((e) => (
        <Card key={e.key}>
          <Pressable onPress={() => nav.push('exerciseHistory', { exerciseId: e.exerciseId })} accessibilityRole="link"
            accessibilityLabel={`${exerciseName(e.exerciseId)}, show full history`}>
            <Txt h={2} style={{ color: t.accent }}>{exerciseName(e.exerciseId)} ›</Txt>
          </Pressable>
          {e.sets.map((s, i) => (
            <Txt key={s.id}>{i + 1}. {s.reps} × {toDisplay(s.weight, unit)} {unit}{s.done ? '' : ' (not marked done)'}</Txt>
          ))}
        </Card>
      ))}
      <Button kind="secondary" title="Edit workout" onPress={() => setDraft(w)} />
      <Button kind="danger" title="Delete workout" onPress={async () => {
        if (await confirm('Delete workout?', 'This workout and its sets will be removed from your history and statistics.')) { remove('workouts', w.id); nav.pop(); }
      }} />
    </Screen>
  );
}

export function ExerciseHistory({ exerciseId }: { exerciseId: string }) {
  const { workouts, exerciseName, unit } = useStore();
  const rows = workouts.map((w) => ({ w, sets: w.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets) })).filter((r) => r.sets.length);
  return (
    <Screen title={exerciseName(exerciseId)}>
      {!rows.length && <Txt muted>You have not done this exercise yet.</Txt>}
      {rows.map(({ w, sets }) => {
        const best = Math.max(...sets.map((s) => e1rm(s.weight, s.reps)));
        return (
          <Card key={w.id}>
            <Txt h={2}>{fmtDate(w.startedAt)}</Txt>
            <Txt>{sets.map((s) => `${s.reps} × ${toDisplay(s.weight, unit)}`).join(' · ')} {unit}</Txt>
            <Txt muted>Best estimated 1RM: {toDisplay(Math.round(best * 10) / 10, unit)} {unit}</Txt>
          </Card>
        );
      })}
    </Screen>
  );
}
