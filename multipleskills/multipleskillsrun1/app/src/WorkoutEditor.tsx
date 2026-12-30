import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Workout, WSet } from './logic/types';
import { addSet, deleteSet, moveExercise, removeExercise, toggleSetDone, updateSet, addExercise } from './logic/workout';
import { lastPerformance } from './logic/history';
import { toDisplay, fromDisplay } from './logic/units';
import { useStore } from './store';
import { useTheme } from './theme';
import { useNav } from './nav';
import { Button, Card, confirm, Row, Txt } from './ui';

function NumInput({ value, onCommit, label, decimal }: { value: number; onCommit: (n: number) => void; label: string; decimal?: boolean }) {
  const t = useTheme();
  const [text, setText] = useState(value ? String(value) : '');
  useEffect(() => { if ((parseFloat(text.replace(',', '.')) || 0) !== value) setText(value ? String(value) : ''); }, [value]);
  return (
    <TextInput
      accessibilityLabel={label} value={text} placeholder="0" placeholderTextColor={t.muted} selectTextOnFocus
      keyboardType={decimal ? 'decimal-pad' : 'number-pad'} inputMode={decimal ? 'decimal' : 'numeric'}
      onChangeText={(s) => {
        const clean = s.replace(decimal ? /[^0-9.,]/g : /[^0-9]/g, '');
        setText(clean);
        const n = parseFloat(clean.replace(',', '.'));
        onCommit(Number.isFinite(n) && n >= 0 ? Math.min(n, 9999) : 0);
      }}
      style={[st.num, { backgroundColor: t.field, color: t.text, borderColor: t.border }]} />
  );
}

export function WorkoutEditor({ workout, onChange, live }: { workout: Workout; onChange: (w: Workout) => void; live?: boolean }) {
  const t = useTheme();
  const nav = useNav();
  const { exerciseName, unit, data } = useStore();
  const latest = useRef(workout);
  latest.current = workout; // the picker calls back later; use the workout as it is then
  // Previous results come from other finished workouts, never this one.
  const history = data.workouts.filter((w) => w.id !== workout.id);
  const fmtSet = (s: WSet) => `${s.reps} × ${toDisplay(s.weight, unit)} ${unit}`;

  return (
    <View style={{ gap: 12 }}>
      {workout.exercises.map((ex, i) => {
        const prev = lastPerformance(history.filter((w) => w.startedAt < workout.startedAt), ex.exerciseId);
        const name = exerciseName(ex.exerciseId);
        return (
          <Card key={ex.key}>
            <Row>
              <Txt h={2} style={{ flex: 1 }}>{name}</Txt>
              <IconBtn label={`Move ${name} up`} text="↑" onPress={() => onChange(moveExercise(workout, i, -1))} disabled={i === 0} />
              <IconBtn label={`Move ${name} down`} text="↓" onPress={() => onChange(moveExercise(workout, i, 1))} disabled={i === workout.exercises.length - 1} />
              <IconBtn label={`Remove ${name}`} text="✕" danger onPress={async () => {
                if (!ex.sets.some((s) => s.reps > 0) || (await confirm('Remove exercise?', `${name} and its sets will be removed from this workout.`, 'Remove')))
                  onChange(removeExercise(workout, ex.key));
              }} />
            </Row>
            <Txt muted style={{ fontSize: 14 }} accessibilityLabel={prev ? `Last time: ${prev.map(fmtSet).join(', ')}` : 'No previous results'}>
              {prev ? `Last time: ${prev.map(fmtSet).join(' · ')}` : 'First time — no previous results'}
            </Txt>
            <Row style={{ paddingHorizontal: 2 }}>
              <Text style={[st.colSet, { color: t.muted }]}>Set</Text>
              <Text style={[st.colIn, { color: t.muted }]}>{unit}</Text>
              <Text style={[st.colIn, { color: t.muted }]}>Reps</Text>
              <Text style={[st.colBtn, { color: t.muted }]}>Done</Text>
              <View style={st.colBtn} />
            </Row>
            {ex.sets.map((set, j) => (
              <Row key={set.id} style={set.done ? { backgroundColor: t.field, borderRadius: 10 } : undefined}>
                <Text style={[st.colSet, { color: t.text, fontWeight: '700' }]}>{j + 1}</Text>
                <View style={st.colIn}>
                  <NumInput decimal label={`Set ${j + 1} weight in ${unit}`} value={toDisplay(set.weight, unit)}
                    onCommit={(n) => onChange(updateSet(workout, ex.key, set.id, { weight: fromDisplay(n, unit) }))} />
                </View>
                <View style={st.colIn}>
                  <NumInput label={`Set ${j + 1} reps`} value={set.reps} onCommit={(n) => onChange(updateSet(workout, ex.key, set.id, { reps: Math.round(n) }))} />
                </View>
                <Pressable
                  accessibilityRole="checkbox" accessibilityState={{ checked: set.done }} accessibilityLabel={`Set ${j + 1} completed`}
                  onPress={() => onChange(toggleSetDone(workout, ex.key, set.id))}
                  style={[st.check, st.colBtn, { borderColor: set.done ? t.success : t.border, backgroundColor: set.done ? t.success : 'transparent' }]}>
                  <Text style={{ color: set.done ? t.card : t.muted, fontSize: 20, fontWeight: '900' }}>{set.done ? '✓' : ''}</Text>
                </Pressable>
                <IconBtn label={`Delete set ${j + 1}`} text="🗑" onPress={() => onChange(deleteSet(workout, ex.key, set.id))} />
              </Row>
            ))}
            <Button small kind="secondary" title="+ Add set" label={`Add set to ${name}`} onPress={() => onChange(addSet(workout, ex.key))} />
          </Card>
        );
      })}
      <Button kind={workout.exercises.length ? 'secondary' : 'primary'} title="+ Add exercise"
        onPress={() => nav.push('pickExercise', { onPick: (id: string) => onChange(addExercise(latest.current, id, history.filter((w) => w.startedAt < workout.startedAt))) })} />
      {live && !workout.exercises.length && <Txt muted style={{ textAlign: 'center' }}>Add an exercise to start logging sets.</Txt>}
    </View>
  );
}

export function IconBtn({ label, text, onPress, disabled, danger }: { label: string; text: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled} hitSlop={4}
      style={({ pressed }) => [st.icon, { opacity: disabled ? 0.3 : pressed ? 0.6 : 1 }]}>
      <Text style={{ fontSize: 20, color: danger ? t.danger : t.text }}>{text}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  num: { minHeight: 48, borderRadius: 10, borderWidth: 1, fontSize: 20, fontWeight: '600', textAlign: 'center', paddingHorizontal: 4 },
  colSet: { width: 32, textAlign: 'center', fontSize: 14 },
  colIn: { flex: 1, textAlign: 'center', fontSize: 14 },
  colBtn: { width: 48, textAlign: 'center', fontSize: 14 },
  check: { height: 48, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
