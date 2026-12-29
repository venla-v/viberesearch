// Editor for a workout's exercises and sets. Used for the active workout and
// for editing past workouts (FR-8, FR-9, FR-10, FR-16, FR-18, FR-20, FR-21).
//
// NFR-1: sets are pre-filled from last time, so logging a set is usually a
// single tap on the "done" checkbox; adjusting uses ± steppers or typing.

import { router } from 'expo-router';
import { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { findExercise } from '../core/exerciseLibrary';
import {
  lastPerformance,
  personalBests,
  recordsBeaten,
  summariseSets,
  type PersonalBests,
  type RecordKind,
} from '../core/history';
import type { SetEntry, WeightUnit, Workout, WorkoutExercise } from '../core/types';
import { formatWeight, kgToUnit, parseNumberInput, roundTo, unitToKg, weightStep } from '../core/units';
import * as W from '../core/workout';
import { formatDate, t } from '../i18n';
import { useAppState } from '../store/store';
import { radius, spacing, TOUCH, useTheme } from '../theme/theme';
import { useDialog } from './Dialog';
import { Icon } from './Icon';
import { Button, Card, IconButton, T } from './ui';

type Updater = (fn: (w: Workout, at: number) => Workout) => void;

export function WorkoutEditor({
  workout,
  onUpdate,
  onAddExercise,
  onSetCompleted,
}: {
  workout: Workout;
  onUpdate: Updater;
  onAddExercise: () => void;
  onSetCompleted?: () => void;
}) {
  const history = useAppState((d) => d.workouts);
  const custom = useAppState((d) => d.exercises);
  const unit = useAppState((d) => d.settings.unit);

  return (
    <View style={styles.list}>
      {workout.exercises.length === 0 ? <T variant="muted">{t('workout.noExercises')}</T> : null}
      {workout.exercises.map((we, index) => (
        <ExerciseCard
          key={we.id}
          we={we}
          index={index}
          count={workout.exercises.length}
          workout={workout}
          history={history}
          name={findExercise(custom, we.exerciseId)?.name ?? t('common.unknownExercise')}
          unit={unit}
          onUpdate={onUpdate}
          onSetCompleted={onSetCompleted}
        />
      ))}
      <Button
        label={t('workout.addExercise')}
        icon="plus"
        variant="secondary"
        onPress={onAddExercise}
        testID="add-exercise"
      />
    </View>
  );
}

const ExerciseCard = memo(function ExerciseCard({
  we,
  index,
  count,
  workout,
  history,
  name,
  unit,
  onUpdate,
  onSetCompleted,
}: {
  we: WorkoutExercise;
  index: number;
  count: number;
  workout: Workout;
  history: Record<string, Workout>;
  name: string;
  unit: WeightUnit;
  onUpdate: Updater;
  onSetCompleted?: () => void;
}) {
  const c = useTheme();
  const dialog = useDialog();
  const options = { before: workout.startedAt, excludeWorkoutId: workout.id };
  const prev = useMemo(
    () => lastPerformance(history, we.exerciseId, options),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [history, we.exerciseId, workout.id, workout.startedAt],
  );
  const pb = useMemo(
    () => personalBests(history, we.exerciseId, options),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [history, we.exerciseId, workout.id, workout.startedAt],
  );
  const fmt = (kg: number | null) => formatWeight(kg, unit);
  const done = we.sets.filter((s) => s.completed).length;

  async function remove() {
    const ok = await dialog.confirm({
      title: t('workout.removeExerciseTitle', { name }),
      message: t('workout.removeExerciseMessage'),
      confirmLabel: t('common.remove'),
      destructive: true,
    });
    if (ok) onUpdate((w, at) => W.removeExercise(w, we.id, at));
  }

  async function editNote() {
    const note = await dialog.prompt({
      title: t('workout.exerciseNote', { name }),
      label: t('common.note'),
      defaultValue: we.note ?? '',
    });
    if (note !== null) onUpdate((w, at) => W.setExerciseNote(w, we.id, note.trim(), at));
  }

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <Pressable
          style={styles.headerTitle}
          onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: we.exerciseId } })}
          accessibilityRole="link"
          accessibilityLabel={`${name}. ${t('exercises.viewHistory')}`}
        >
          <T variant="heading">{name}</T>
          <T variant="small">{t('workout.completedOf', { done, total: we.sets.length })}</T>
        </Pressable>
        <IconButton
          icon="up"
          label={`${t('common.moveUp')}: ${name}`}
          disabled={index === 0}
          onPress={() => onUpdate((w, at) => W.moveExercise(w, we.id, -1, at))}
        />
        <IconButton
          icon="down"
          label={`${t('common.moveDown')}: ${name}`}
          disabled={index === count - 1}
          onPress={() => onUpdate((w, at) => W.moveExercise(w, we.id, 1, at))}
        />
        <IconButton icon="note" label={t('workout.exerciseNote', { name })} onPress={editNote} />
        <IconButton icon="trash" label={`${t('common.remove')}: ${name}`} onPress={remove} color={c.danger} />
      </View>
      <T variant="small">
        {prev
          ? t('workout.lastTime', { date: formatDate(prev.date), summary: summariseSets(prev.sets, fmt) })
          : t('workout.firstTime')}
      </T>
      {we.note ? (
        <Pressable onPress={editNote} accessibilityRole="button" accessibilityLabel={`${t('common.note')}: ${we.note}`}>
          <T variant="small" style={styles.note}>
            {`${t('common.note')}: ${we.note}`}
          </T>
        </Pressable>
      ) : null}
      {we.sets.map((s, i) => (
        <SetRow
          key={s.id}
          set={s}
          n={i + 1}
          prev={prev?.sets[i] ?? null}
          unit={unit}
          pb={pb}
          onChange={(patch) => onUpdate((w, at) => W.updateSet(w, we.id, s.id, patch, at))}
          onToggle={() => {
            if (!s.completed) onSetCompleted?.();
            onUpdate((w, at) => W.toggleSetCompleted(w, we.id, s.id, at));
          }}
          onDelete={() => onUpdate((w, at) => W.deleteSet(w, we.id, s.id, at))}
        />
      ))}
      <Button
        label={t('workout.addSet')}
        icon="plus"
        variant="ghost"
        onPress={() => onUpdate((w, at) => W.addSet(w, we.id, at))}
        accessibilityLabel={`${t('workout.addSet')}: ${name}`}
      />
    </Card>
  );
});

const RECORD_LABEL: Record<RecordKind, () => string> = {
  weight: () => t('workout.recordWeight'),
  e1rm: () => t('workout.recordE1rm'),
  reps: () => t('workout.recordReps'),
};

const SetRow = memo(function SetRow({
  set,
  n,
  prev,
  unit,
  pb,
  onChange,
  onToggle,
  onDelete,
}: {
  set: SetEntry;
  n: number;
  prev: SetEntry | null;
  unit: WeightUnit;
  pb: PersonalBests;
  onChange: (patch: Partial<Pick<SetEntry, 'reps' | 'weight'>>) => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const c = useTheme();
  const records = set.completed ? recordsBeaten(set, pb) : [];
  const prevText = prev
    ? prev.weight && prev.weight > 0
      ? `${formatWeight(prev.weight, unit)} × ${prev.reps}`
      : `× ${prev.reps}`
    : '–';
  const displayWeight = set.weight === null ? null : roundTo(kgToUnit(set.weight, unit), 2);

  return (
    <View
      style={[
        styles.setRow,
        {
          borderColor: set.completed ? c.success : c.border,
          backgroundColor: set.completed ? c.successSoft : c.surface,
        },
      ]}
    >
      <View style={styles.setTop}>
        <T variant="label" color={c.text} style={styles.setNumber}>
          {t('workout.setLabel', { n })}
        </T>
        <T variant="small" style={styles.flex} numberOfLines={1}>
          {`${t('workout.previous')}: ${prevText}`}
        </T>
        <IconButton
          icon="trash"
          label={t('workout.deleteSetLabel', { n })}
          onPress={onDelete}
          color={c.textMuted}
          size={20}
        />
        <Pressable
          testID={`complete-set-${n}`}
          onPress={onToggle}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: set.completed }}
          accessibilityLabel={t('workout.completeLabel', { n })}
          style={[
            styles.check,
            {
              backgroundColor: set.completed ? c.success : c.surface,
              borderColor: set.completed ? c.success : c.textMuted,
            },
          ]}
        >
          <Icon name="check" color={set.completed ? c.onSuccess : c.textMuted} size={22} />
          <T variant="label" color={set.completed ? c.onSuccess : c.textMuted}>
            {set.completed ? t('common.done') : ''}
          </T>
        </Pressable>
      </View>
      <View style={styles.setBottom}>
        <Stepper
          value={displayWeight}
          unitLabel={unit}
          step={weightStep(unit)}
          label={t('workout.weightLabel', { n, unit })}
          what={t('workout.weight')}
          decimal
          onChange={(v) => onChange({ weight: v === null ? null : unitToKg(v, unit) })}
        />
        <Stepper
          value={set.reps}
          unitLabel={t('workout.reps').toLowerCase()}
          step={1}
          label={t('workout.repsLabel', { n })}
          what={t('workout.reps')}
          onChange={(v) => onChange({ reps: v === null ? null : Math.round(v) })}
        />
      </View>
      {records.length ? (
        <View style={styles.record} accessibilityLiveRegion="polite">
          <Icon name="trophy" color={c.text} size={16} />
          <T variant="small" color={c.text} style={styles.bold}>
            {`${t('workout.newRecord')}: ${records.map((r) => RECORD_LABEL[r]()).join(', ')}`}
          </T>
        </View>
      ) : null}
    </View>
  );
});

function Stepper({
  value,
  unitLabel,
  step,
  label,
  what,
  decimal,
  onChange,
}: {
  value: number | null;
  unitLabel: string;
  step: number;
  label: string;
  what: string;
  decimal?: boolean;
  onChange: (v: number | null) => void;
}) {
  const c = useTheme();
  // While typing, show the raw text (e.g. "62."); otherwise show the stored value.
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const shown = focused ? text : value === null ? '' : String(value);

  function bump(delta: number) {
    const next = Math.max(0, roundTo((value ?? 0) + delta, 2));
    onChange(next);
  }

  return (
    <View style={[styles.stepper, { borderColor: c.border }]}>
      <Pressable
        onPress={() => bump(-step)}
        accessibilityRole="button"
        accessibilityLabel={t('workout.decrease', { what: `${what} ${label}` })}
        style={[styles.stepBtn, { backgroundColor: c.surfaceAlt }]}
        hitSlop={2}
      >
        <Icon name="minus" color={c.text} size={18} />
      </Pressable>
      <View style={styles.stepValue}>
        <TextInput
          value={shown}
          onChangeText={(s) => {
            setText(s);
            if (s.trim() === '') onChange(null);
            else {
              const v = parseNumberInput(s);
              if (v !== null) onChange(decimal ? v : Math.round(v));
            }
          }}
          onFocus={() => {
            setText(value === null ? '' : String(value));
            setFocused(true);
          }}
          onBlur={() => setFocused(false)}
          keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
          inputMode={decimal ? 'decimal' : 'numeric'}
          selectTextOnFocus
          accessibilityLabel={label}
          placeholder="0"
          placeholderTextColor={c.textMuted}
          style={[styles.stepInput, { color: c.text }]}
          maxLength={7}
        />
        <T variant="small" style={styles.unit}>
          {unitLabel}
        </T>
      </View>
      <Pressable
        onPress={() => bump(step)}
        accessibilityRole="button"
        accessibilityLabel={t('workout.increase', { what: `${what} ${label}` })}
        style={[styles.stepBtn, { backgroundColor: c.surfaceAlt }]}
        hitSlop={2}
      >
        <Icon name="plus" color={c.text} size={18} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  card: { padding: spacing.md },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  header: { flexDirection: 'row', alignItems: 'center' },
  headerTitle: { flex: 1, minHeight: TOUCH, justifyContent: 'center' },
  note: { fontStyle: 'italic' },
  setRow: { borderWidth: 1, borderRadius: radius.md, padding: spacing.sm, gap: spacing.xs },
  setTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  setNumber: { minWidth: 48 },
  check: {
    minWidth: 76,
    height: TOUCH,
    borderRadius: radius.sm,
    borderWidth: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  setBottom: { flexDirection: 'row', gap: spacing.sm },
  stepper: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
    borderWidth: 1,
    borderRadius: radius.sm,
    overflow: 'hidden',
    minHeight: TOUCH,
  },
  stepBtn: { width: 44, alignItems: 'center', justifyContent: 'center' },
  stepValue: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  stepInput: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'right',
    minWidth: 28,
    flexShrink: 1,
    padding: 0,
    fontVariant: ['tabular-nums'],
  },
  unit: { marginLeft: 3 },
  record: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
