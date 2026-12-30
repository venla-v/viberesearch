import React, { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { ExercisePicker, useExerciseName } from './ExercisePicker';
import { live, useStore } from './store';
import { useTheme } from './theme';
import { Button, Card, NumberInput, Row, Txt } from './ui';
import { t } from './i18n';
import { addExercise, addSet, moveExercise, removeExercise, removeSet, toggleSet, updateSet } from './logic/workout';
import { isPersonalBest, lastPerformance } from './logic/history';
import { formatWeight, unitToKg } from './logic/units';
import type { Session } from './types';

/** Shared editor for the active workout and for editing past workouts (FR-8, FR-9, FR-10, FR-18, FR-21). */
export function WorkoutEditor({ session, onChange }: { session: Session; onChange: (s: Session) => void }) {
  const th = useTheme();
  const nav = useNavigation<any>();
  const sessions = live(useStore((s) => s.data.sessions));
  const unit = useStore((s) => s.data.settings.unit);
  const name = useExerciseName();
  const [picking, setPicking] = useState(false);

  return (
    <View>
      {!session.exercises.length && <Txt muted style={{ marginBottom: 12 }}>{t.workout.noExercises}</Txt>}
      {session.exercises.map((ex, i) => {
        const prev = lastPerformance(sessions, ex.exerciseId, session);
        return (
          <Card key={ex.id}>
            <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
              <Pressable accessibilityRole="link" onPress={() => nav.navigate('ExerciseHistory', { exerciseId: ex.exerciseId })} style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}>
                <Txt style={{ fontSize: 18, fontWeight: '700' }}>{name(ex.exerciseId)}</Txt>
              </Pressable>
              <Button small variant="ghost" label="↑" a11y={`${t.common.moveUp}: ${name(ex.exerciseId)}`} onPress={() => onChange(moveExercise(session, i, -1))} disabled={i === 0} />
              <Button small variant="ghost" label="↓" a11y={`${t.common.moveDown}: ${name(ex.exerciseId)}`} onPress={() => onChange(moveExercise(session, i, 1))} disabled={i === session.exercises.length - 1} />
              <Button small variant="ghost" label="✕" a11y={`${t.common.remove}: ${name(ex.exerciseId)}`} onPress={() => onChange(removeExercise(session, ex.id))} />
            </Row>
            <Txt muted style={{ fontSize: 14, marginBottom: 8 }}>
              {prev
                ? `${t.workout.lastTime} (${new Date(prev.session.startedAt).toLocaleDateString()}): ${prev.sets.map((s) => `${formatWeight(s.weight, unit)}×${s.reps}`).join(', ')}`
                : t.workout.firstTime}
            </Txt>
            <Row style={{ marginBottom: 4 }}>
              <Txt muted style={{ width: 36, fontSize: 13 }}>{t.workout.set}</Txt>
              <Txt muted style={{ width: 84, fontSize: 13, textAlign: 'center' }}>{unit}</Txt>
              <Txt muted style={{ width: 64, fontSize: 13, textAlign: 'center' }}>{t.workout.reps}</Txt>
            </Row>
            {ex.sets.map((st, j) => {
              const pb = st.completed && isPersonalBest(sessions, ex.exerciseId, st, session);
              return (
                <Row key={st.id} style={{ marginBottom: 6 }}>
                  <Txt style={{ width: 36, fontWeight: '600' }}>{j + 1}</Txt>
                  <NumberInput
                    label={`${t.workout.weight(unit)}, ${t.workout.set} ${j + 1}`}
                    value={Number(formatWeight(st.weight, unit))}
                    onChange={(v) => onChange(updateSet(session, ex.id, st.id, { weight: unitToKg(v, unit) }))}
                  />
                  <NumberInput label={`${t.workout.reps}, ${t.workout.set} ${j + 1}`} width={64} value={st.reps} onChange={(v) => onChange(updateSet(session, ex.id, st.id, { reps: Math.max(0, Math.round(v)) }))} />
                  <Pressable
                    accessibilityRole="checkbox"
                    aria-checked={st.completed}
                    accessibilityLabel={t.workout.completeSet(j + 1)}
                    onPress={() => onChange(toggleSet(session, ex.id, st.id))}
                    style={{
                      width: 52, height: 48, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center',
                      borderColor: st.completed ? th.success : th.border, backgroundColor: st.completed ? th.success : 'transparent',
                    }}
                  >
                    <Txt style={{ color: st.completed ? th.card : th.muted, fontSize: 22, fontWeight: '700' }}>✓</Txt>
                  </Pressable>
                  {pb ? <Txt style={{ color: th.success, fontWeight: '700' }}>🏆 {t.workout.pbLong}</Txt> : null}
                  <View style={{ flex: 1 }} />
                  <Button small variant="ghost" label="✕" a11y={t.workout.deleteSet(j + 1)} onPress={() => onChange(removeSet(session, ex.id, st.id))} />
                </Row>
              );
            })}
            <Button small label={`+ ${t.workout.addSet}`} onPress={() => onChange(addSet(session, ex.id))} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
            <TextInput
              accessibilityLabel={`${t.workout.note}: ${name(ex.exerciseId)}`}
              placeholder={`${t.workout.note}…`}
              placeholderTextColor={th.muted}
              value={ex.note ?? ''}
              onChangeText={(note) => onChange({ ...session, exercises: session.exercises.map((e) => (e.id === ex.id ? { ...e, note } : e)) })}
              style={{ marginTop: 8, minHeight: 44, color: th.text, borderBottomWidth: 1, borderColor: th.border, fontSize: 15 }}
            />
          </Card>
        );
      })}
      <Button variant="primary" label={`+ ${t.picker.title}`} onPress={() => setPicking(true)} style={{ marginBottom: 16 }} />
      <ExercisePicker
        visible={picking}
        onClose={() => setPicking(false)}
        onPick={(id) => { setPicking(false); onChange(addExercise(session, id, sessions)); }}
      />
    </View>
  );
}

