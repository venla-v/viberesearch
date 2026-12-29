/**
 * Exercise + set editor shared by the active workout (FR-8..FR-10, FR-16, FR-18..FR-20)
 * and by editing a finished workout from history (FR-21).
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { memo, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View, Pressable } from 'react-native';
import { lastPerformance, personalBests, recordsBeaten, type RecordKind } from '../core/history';
import type { WeightUnit, WorkoutExercise, WorkoutSession, WorkoutSet } from '../core/types';
import { formatWeight, kgToUnit, parseNumber, unitToKg } from '../core/units';
import {
  addExercise,
  addSet,
  deleteSet,
  moveExercise,
  removeExercise,
  setExerciseNote,
  toggleSetCompleted,
  updateSet,
} from '../core/workout';
import { formatDate, t } from '../i18n';
import { exerciseName, useExercises, useSettings } from '../state/store';
import { MIN_TOUCH, useTheme } from '../theme';
import { useDialogs } from './Dialogs';
import { ExercisePicker } from './ExercisePicker';
import { Button, Card, IconButton, Txt } from './ui';

type Update = (fn: (w: WorkoutSession, now: number) => WorkoutSession) => void;

export function WorkoutEditor({
  workout,
  update,
  history,
  mode,
  onSetCompleted,
}: {
  workout: WorkoutSession;
  update: Update;
  history: WorkoutSession[];
  mode: 'active' | 'history';
  onSetCompleted?: () => void;
}) {
  const [picking, setPicking] = useState(false);
  const th = useTheme();
  return (
    <View>
      {workout.exercises.length === 0 ? <Txt variant="muted" style={{ marginBottom: 12 }}>{t('workout.empty')}</Txt> : null}
      {workout.exercises.map((ex, i) => (
        <ExerciseCard
          key={ex.key}
          ex={ex}
          index={i}
          count={workout.exercises.length}
          workoutId={workout.id}
          update={update}
          history={history}
          mode={mode}
          onSetCompleted={onSetCompleted}
        />
      ))}
      <Button
        title={t('workout.addExercise')}
        variant="secondary"
        large
        onPress={() => setPicking(true)}
        icon={<Ionicons name="add" size={22} color={th.text} />}
      />
      <ExercisePicker
        visible={picking}
        onClose={() => setPicking(false)}
        onPick={(id) =>
          update((w, now) => {
            const next = addExercise(w, id, history, now);
            if (mode === 'history') {
              const last = next.exercises[next.exercises.length - 1];
              return { ...next, exercises: next.exercises.map((e) => (e.key === last.key ? { ...e, sets: e.sets.map((s) => ({ ...s, completed: true })) } : e)) };
            }
            return next;
          })
        }
      />
    </View>
  );
}

const ExerciseCard = memo(function ExerciseCard({
  ex,
  index,
  count,
  workoutId,
  update,
  history,
  mode,
  onSetCompleted,
}: {
  ex: WorkoutExercise;
  index: number;
  count: number;
  workoutId: string;
  update: Update;
  history: WorkoutSession[];
  mode: 'active' | 'history';
  onSetCompleted?: () => void;
}) {
  const th = useTheme();
  const { byId } = useExercises();
  const { unit } = useSettings();
  const { confirm } = useDialogs();
  const name = exerciseName(byId, ex.exerciseId);
  const prev = useMemo(() => lastPerformance(history, ex.exerciseId, workoutId), [history, ex.exerciseId, workoutId]);
  const bests = useMemo(() => personalBests(history, ex.exerciseId, workoutId), [history, ex.exerciseId, workoutId]);
  const [noteOpen, setNoteOpen] = useState(!!ex.note);

  const remove = async () => {
    const hasDone = ex.sets.some((s) => s.completed);
    if (hasDone && !(await confirm({ title: `${t('workout.removeExercise')}?`, message: name, confirmLabel: t('common.remove'), destructive: true }))) return;
    update((w, now) => removeExercise(w, ex.key, now));
  };

  return (
    <Card>
      <View style={styles.exHeader}>
        <Pressable
          style={{ flex: 1, minHeight: MIN_TOUCH, justifyContent: 'center' }}
          onPress={() => router.push(`/exercise/${ex.exerciseId}`)}
          accessibilityRole="link"
          accessibilityHint={t('workout.exerciseHistory')}
        >
          <Txt variant="h3" style={{ color: th.primary }}>
            {name}
          </Txt>
        </Pressable>
        <IconButton label={`${t('common.moveUp')}: ${name}`} disabled={index === 0} onPress={() => update((w, now) => moveExercise(w, ex.key, -1, now))}>
          <Ionicons name="arrow-up" size={22} color={th.text} />
        </IconButton>
        <IconButton label={`${t('common.moveDown')}: ${name}`} disabled={index === count - 1} onPress={() => update((w, now) => moveExercise(w, ex.key, 1, now))}>
          <Ionicons name="arrow-down" size={22} color={th.text} />
        </IconButton>
        <IconButton label={`${t('workout.removeExercise')}: ${name}`} onPress={remove}>
          <Ionicons name="trash-outline" size={22} color={th.danger} />
        </IconButton>
      </View>

      <Text style={{ color: th.textMuted, fontSize: 14, marginBottom: 8 }}>
        {prev
          ? `${t('workout.previous', { date: formatDate(prev.date) })} ${prev.sets.map((s) => `${formatWeight(s.weightKg, unit, false)}×${s.reps}`).join(', ')} ${unit}`
          : t('workout.noPrevious')}
      </Text>

      <View style={styles.setHeader} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Text style={[styles.colSet, styles.colHead, { color: th.textMuted }]}>{t('workout.set')}</Text>
        <Text style={[styles.colInput, styles.colHead, { color: th.textMuted }]}>
          {t('workout.weight')} ({unit})
        </Text>
        <Text style={[styles.colInput, styles.colHead, { color: th.textMuted }]}>{t('workout.reps')}</Text>
        <View style={{ width: mode === 'active' ? MIN_TOUCH * 2 + 8 : MIN_TOUCH }} />
      </View>

      {ex.sets.map((s, i) => (
        <SetRow
          key={s.id}
          set={s}
          n={i + 1}
          unit={unit}
          mode={mode}
          exerciseName={name}
          records={recordsBeaten(s, bests)}
          onChange={(patch) => update((w, now) => updateSet(w, ex.key, s.id, patch, now))}
          onToggle={() => {
            if (!s.completed) onSetCompleted?.();
            update((w, now) => toggleSetCompleted(w, ex.key, s.id, now));
          }}
          onDelete={() => update((w, now) => deleteSet(w, ex.key, s.id, now))}
        />
      ))}

      <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
        <Button title={t('workout.addSet')} variant="secondary" onPress={() => update((w, now) => addSet(w, ex.key, now, mode === 'history'))} style={{ flex: 1 }} />
        {!noteOpen ? <Button title={t('workout.note')} variant="ghost" onPress={() => setNoteOpen(true)} /> : null}
      </View>
      {noteOpen ? (
        <TextInput
          accessibilityLabel={`${t('workout.note')}: ${name}`}
          placeholder={t('workout.notePlaceholder')}
          placeholderTextColor={th.textMuted}
          value={ex.note ?? ''}
          onChangeText={(text) => update((w, now) => setExerciseNote(w, ex.key, text, now))}
          multiline
          maxLength={500}
          style={[styles.note, { color: th.text, borderColor: th.border, backgroundColor: th.card }]}
        />
      ) : null}
    </Card>
  );
});

function recordLabel(r: RecordKind) {
  return r === 'weight' ? t('workout.recordWeight') : r === 'reps' ? t('workout.recordReps') : t('workout.recordE1rm');
}

const SetRow = memo(function SetRow({
  set,
  n,
  unit,
  mode,
  exerciseName: exName,
  records,
  onChange,
  onToggle,
  onDelete,
}: {
  set: WorkoutSet;
  n: number;
  unit: WeightUnit;
  mode: 'active' | 'history';
  exerciseName: string;
  records: RecordKind[];
  onChange: (p: Partial<Omit<WorkoutSet, 'id'>>) => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const th = useTheme();
  const displayWeight = (kg: number) => (kg === 0 ? '' : String(Math.round(kgToUnit(kg, unit) * 100) / 100));
  const [w, setW] = useState(displayWeight(set.weightKg));
  const [r, setR] = useState(set.reps === 0 ? '' : String(set.reps));

  // Keep text in step when the value changes from outside (unit switch, sync), using the
  // "adjust state while rendering" pattern instead of an effect.
  const [seen, setSeen] = useState({ kg: set.weightKg, reps: set.reps, unit });
  if (seen.kg !== set.weightKg || seen.unit !== unit || seen.reps !== set.reps) {
    setSeen({ kg: set.weightKg, reps: set.reps, unit });
    const parsed = parseNumber(w);
    const typedMatches = parsed == null ? set.weightKg === 0 : Math.abs(unitToKg(parsed, unit) - set.weightKg) < 1e-6;
    if (seen.unit !== unit || !typedMatches) setW(displayWeight(set.weightKg));
    if ((parseNumber(r) ?? 0) !== set.reps) setR(set.reps === 0 ? '' : String(set.reps));
  }

  const done = set.completed;
  const rowBg = done && mode === 'active' ? (th.dark ? '#12301D' : '#DCFCE7') : 'transparent';
  return (
    <View>
      <View style={[styles.setRow, { backgroundColor: rowBg }]}>
        <Text style={[styles.colSet, { color: th.text, fontWeight: '700', fontSize: 16 }]}>{n}</Text>
        <TextInput
          value={w}
          onChangeText={(v) => {
            setW(v);
            const p = parseNumber(v);
            onChange({ weightKg: p == null ? 0 : unitToKg(p, unit) });
          }}
          keyboardType="decimal-pad"
          inputMode="decimal"
          placeholder="0"
          placeholderTextColor={th.textMuted}
          selectTextOnFocus
          accessibilityLabel={`${exName}, ${t('workout.set')} ${n}, ${t('workout.weight')} ${unit}`}
          style={[styles.colInput, styles.input, { color: th.text, borderColor: th.border, backgroundColor: th.card }]}
        />
        <TextInput
          value={r}
          onChangeText={(v) => {
            setR(v);
            const p = parseNumber(v);
            onChange({ reps: p == null ? 0 : Math.round(p) });
          }}
          keyboardType="number-pad"
          inputMode="numeric"
          placeholder="0"
          placeholderTextColor={th.textMuted}
          selectTextOnFocus
          accessibilityLabel={`${exName}, ${t('workout.set')} ${n}, ${t('workout.reps')}`}
          style={[styles.colInput, styles.input, { color: th.text, borderColor: th.border, backgroundColor: th.card }]}
        />
        {mode === 'active' ? (
          <Pressable
            onPress={onToggle}
            accessibilityRole="checkbox"
            aria-checked={done}
            accessibilityLabel={t('workout.completeSet', { n })}
            style={({ pressed }) => [
              styles.check,
              { backgroundColor: done ? th.success : th.cardAlt, borderColor: done ? th.success : th.border, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Ionicons name={done ? 'checkmark' : 'checkmark-outline'} size={26} color={done ? th.onSuccess : th.textMuted} />
          </Pressable>
        ) : null}
        <IconButton label={t('workout.deleteSet', { n })} onPress={onDelete}>
          <Ionicons name="close" size={22} color={th.textMuted} />
        </IconButton>
      </View>
      {records.length > 0 ? (
        <Text style={{ color: th.text, fontSize: 13, fontWeight: '700', marginLeft: 36, marginBottom: 4 }} accessibilityLiveRegion="polite">
          🏆 {t('workout.record', { what: records.map(recordLabel).join(', ') })}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  exHeader: { flexDirection: 'row', alignItems: 'center' },
  setHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  colHead: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3, borderRadius: 8 },
  colSet: { width: 28, textAlign: 'center' },
  colInput: { flex: 1, minWidth: 0 },
  input: { borderWidth: 1, borderRadius: 8, minHeight: MIN_TOUCH, fontSize: 18, textAlign: 'center', paddingHorizontal: 4 },
  check: { width: MIN_TOUCH + 8, height: MIN_TOUCH, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  note: { borderWidth: 1, borderRadius: 8, minHeight: MIN_TOUCH, padding: 10, fontSize: 15, marginTop: 8 },
});
