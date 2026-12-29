import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Button, Card, Field, IconButton, T } from './ui';
import { Stepper } from './NumberInput';
import { findExercise } from '@/core/exerciseLibrary';
import { getPreviousPerformance, groupSets, personalBests, recordsBeaten, type RecordKind } from '@/core/history';
import { formatWeight, fromDisplay, toDisplay, weightStep } from '@/core/units';
import * as W from '@/core/workout';
import type { Exercise, ID, SessionExercise, SetEntry, WeightUnit, WorkoutSession } from '@/core/types';
import { fmt, formatDate, s } from '@/i18n';
import { confirm } from '@/lib/dialogs';
import { useTheme } from '@/theme';

type Updater = (fn: (sess: WorkoutSession, now: number) => WorkoutSession) => void;

export interface SessionEditorProps {
  session: WorkoutSession;
  allSessions: Record<ID, WorkoutSession>;
  customExercises: Record<ID, Exercise>;
  unit: WeightUnit;
  update: Updater;
  onToggleSet?: (exId: ID, setId: ID) => void;
  onAddExercise: () => void;
}

export function setsSummary(sets: SetEntry[], unit: WeightUnit): string {
  return groupSets(sets)
    .map((g) => `${g.count > 1 ? `${g.count} × ` : ''}${g.reps} @ ${formatWeight(g.weightKg, unit)}`)
    .join(', ');
}

export function SessionEditor({ session, allSessions, customExercises, unit, update, onToggleSet, onAddExercise }: SessionEditorProps) {
  return (
    <View style={{ gap: 16 }}>
      {session.exercises.length === 0 ? <T kind="muted">{s.workout.empty}</T> : null}
      {session.exercises.map((ex, i) => (
        <ExerciseCard
          key={ex.id}
          ex={ex}
          index={i}
          count={session.exercises.length}
          session={session}
          allSessions={allSessions}
          exercise={findExercise(customExercises, ex.exerciseId)}
          unit={unit}
          update={update}
          onToggleSet={onToggleSet}
        />
      ))}
      <Button title={s.workout.addExercise} icon="add-circle-outline" variant="secondary" onPress={onAddExercise} />
    </View>
  );
}

const PR_LABEL: Record<RecordKind, string> = { weight: s.workout.prWeight, reps: s.workout.prReps, e1rm: s.workout.prE1rm };

function ExerciseCard({
  ex,
  index,
  count,
  session,
  allSessions,
  exercise,
  unit,
  update,
  onToggleSet,
}: {
  ex: SessionExercise;
  index: number;
  count: number;
  session: WorkoutSession;
  allSessions: Record<ID, WorkoutSession>;
  exercise?: Exercise;
  unit: WeightUnit;
  update: Updater;
  onToggleSet?: (exId: ID, setId: ID) => void;
}) {
  const t = useTheme();
  const router = useRouter();
  const [noteOpen, setNoteOpen] = useState(!!ex.notes);
  const name = exercise?.name ?? s.common.unknownExercise;
  // Previous results and bests exclude this session itself (also when editing a past workout).
  const previous = useMemo(() => {
    const others = Object.values(allSessions).filter((x) => x.startedAt < session.startedAt);
    return getPreviousPerformance(others, ex.exerciseId, session.id);
  }, [allSessions, ex.exerciseId, session.id, session.startedAt]);
  const pb = useMemo(() => {
    const others = Object.values(allSessions).filter((x) => x.startedAt < session.startedAt);
    return personalBests(others, ex.exerciseId, session.id);
  }, [allSessions, ex.exerciseId, session.id, session.startedAt]);

  const toggle = (setId: ID) => (onToggleSet ? onToggleSet(ex.id, setId) : update((x, now) => W.toggleSetCompleted(x, ex.id, setId, now)));

  const removeExercise = async () => {
    if (await confirm(s.workout.removeExerciseTitle, fmt(s.workout.removeExerciseMsg, { name }), s.common.remove))
      update((x, now) => W.removeExercise(x, ex.id, now));
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Pressable
          style={{ flex: 1 }}
          onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: ex.exerciseId } })}
          accessibilityRole="link"
          accessibilityLabel={`${name}, ${s.workout.exerciseHistory}`}
        >
          <T kind="heading">{name}</T>
        </Pressable>
        <IconButton icon="chevron-up" label={`${s.common.moveUp}: ${name}`} disabled={index === 0} onPress={() => update((x, now) => W.moveExercise(x, ex.id, -1, now))} />
        <IconButton icon="chevron-down" label={`${s.common.moveDown}: ${name}`} disabled={index === count - 1} onPress={() => update((x, now) => W.moveExercise(x, ex.id, 1, now))} />
        <IconButton icon="trash-outline" label={`${s.common.remove}: ${name}`} color={t.danger} onPress={removeExercise} />
      </View>

      <View style={[styles.prev, { backgroundColor: t.cardAlt }]}>
        <Ionicons name="time-outline" size={18} color={t.muted} />
        <T kind="small" style={{ flex: 1 }}>
          {previous ? `${fmt(s.workout.lastTime, { date: formatDate(previous.date) })}: ${setsSummary(previous.sets, unit)}` : s.workout.firstTime}
        </T>
      </View>

      {ex.sets.map((set, i) => {
        const prevSet = previous?.sets[i];
        const records = recordsBeaten(set, pb);
        return (
          <View key={set.id} style={[styles.setBlock, { borderColor: t.grid, backgroundColor: set.completed ? t.successBg : 'transparent' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T style={{ fontWeight: '700', minWidth: 52 }}>
                {s.workout.set} {i + 1}
              </T>
              <T kind="small" style={{ flex: 1 }}>
                {prevSet ? `${s.workout.previous}: ${formatWeight(prevSet.weightKg, unit)} × ${prevSet.reps}` : ''}
              </T>
              {records.length ? (
                <View style={[styles.pr, { borderColor: t.success }]} accessibilityLabel={fmt(s.workout.pr, { what: records.map((r) => PR_LABEL[r]).join(', ') })}>
                  <Ionicons name="trophy" size={14} color={t.success} />
                  <T kind="small" style={{ color: t.text, fontWeight: '700' }}>
                    {fmt(s.workout.pr, { what: PR_LABEL[records[0]] })}
                  </T>
                </View>
              ) : null}
              <IconButton
                icon="close"
                size={20}
                color={t.muted}
                label={fmt(s.workout.deleteSet, { n: i + 1 })}
                onPress={() => update((x, now) => W.removeSet(x, ex.id, set.id, now))}
                style={{ minHeight: 36 }}
              />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <View style={{ flex: 1.15, minWidth: 140 }}>
                <T kind="small">
                  {s.workout.weight} ({unit})
                </T>
                <Stepper
                  value={toDisplay(set.weightKg, unit)}
                  step={weightStep(unit)}
                  label={fmt(s.workout.weightLabel, { n: i + 1, unit })}
                  onChange={(v) => update((x, now) => W.updateSet(x, ex.id, set.id, { weightKg: fromDisplay(v, unit) }, now))}
                />
              </View>
              <View style={{ flex: 1, minWidth: 128 }}>
                <T kind="small">{s.workout.reps}</T>
                <Stepper
                  integer
                  value={set.reps}
                  step={1}
                  label={fmt(s.workout.repsLabel, { n: i + 1 })}
                  onChange={(v) => update((x, now) => W.updateSet(x, ex.id, set.id, { reps: v }, now))}
                />
              </View>
              <Pressable
                onPress={() => toggle(set.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: set.completed }}
                accessibilityLabel={fmt(set.completed ? s.workout.markNotDone : s.workout.markDone, { n: i + 1 })}
                style={[
                  styles.check,
                  { borderColor: set.completed ? t.success : t.border, backgroundColor: set.completed ? t.success : t.input },
                ]}
              >
                <Ionicons name="checkmark" size={30} color={set.completed ? t.card : t.muted} />
              </Pressable>
            </View>
          </View>
        );
      })}

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          title={s.workout.addSet}
          icon="add"
          variant="secondary"
          compact
          style={{ flex: 1 }}
          onPress={() => update((x, now) => W.addSet(x, ex.id, now))}
          accessibilityLabel={`${s.workout.addSet}: ${name}`}
        />
        <Button
          title={s.workout.noteExercise}
          icon="create-outline"
          variant="ghost"
          compact
          onPress={() => setNoteOpen(!noteOpen)}
          accessibilityLabel={`${s.workout.noteExercise}: ${name}`}
        />
      </View>
      {noteOpen ? (
        <Field
          placeholder={s.workout.notePlaceholder}
          accessibilityLabel={`${s.workout.noteExercise}: ${name}`}
          value={ex.notes ?? ''}
          onChangeText={(v) => update((x, now) => W.setExerciseNote(x, ex.id, v, now))}
          multiline
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  prev: { flexDirection: 'row', gap: 8, padding: 10, borderRadius: 10, alignItems: 'center' },
  setBlock: { gap: 4, borderTopWidth: 1, paddingTop: 8, paddingHorizontal: 4, borderRadius: 8 },
  check: { width: 56, height: 56, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-end' },
  pr: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2 },
});
