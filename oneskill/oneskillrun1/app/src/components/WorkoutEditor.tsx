import Ionicons from '@expo/vector-icons/Ionicons';
import React, { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { lastPerformance, personalBests, recordsBeaten, type PersonalBests } from '../core/history';
import type { ID, SessionExercise, SetEntry, WeightUnit, WorkoutSession } from '../core/types';
import { formatWeight, parseDecimal, parseReps, unitToKg } from '../core/units';
import {
  addExercise,
  addSet,
  deleteSet,
  moveExercise,
  removeExercise,
  renameSession,
  setExerciseNote,
  setSessionNote,
  toggleSetCompleted,
  updateSet,
} from '../core/workout';
import { formatDate, t } from '../i18n';
import { useExercises } from '../state/store';
import { confirmDestructive } from './Dialog';
import { ExercisePicker } from './ExercisePicker';
import { TOUCH, useTheme } from './theme';
import { Button, Card, Field, IconButton, P } from './ui';

type Update = (fn: (s: WorkoutSession) => WorkoutSession) => void;

export function formatSetsShort(sets: SetEntry[], unit: WeightUnit): string {
  return sets.map((s) => `${formatWeight(s.weightKg, unit, false)} × ${s.reps ?? '–'}`).join(', ') + ` (${unit})`;
}

/** Editor for a workout's exercises and sets. Used for the live workout and for editing history (FR-8, FR-9, FR-21). */
export function WorkoutEditor({
  session,
  update,
  history,
  unit,
  onSetCompleted,
}: {
  session: WorkoutSession;
  update: Update;
  history: WorkoutSession[];
  unit: WeightUnit;
  onSetCompleted?: () => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const { byId } = useExercises();
  // Previous history is everything that started before this workout.
  const opts = useMemo(() => ({ excludeSessionId: session.id, before: session.startedAt }), [session.id, session.startedAt]);

  return (
    <View>
      <Field
        label={t('workout.name')}
        value={session.name}
        onChangeText={(v) => update((s) => renameSession(s, v))}
        maxLength={60}
      />
      {session.exercises.length === 0 && (
        <Card>
          <P muted>{t('workout.noExercises')}</P>
        </Card>
      )}
      {session.exercises.map((ex, i) => (
        <ExerciseCard
          key={ex.id}
          ex={ex}
          index={i}
          count={session.exercises.length}
          name={byId.get(ex.exerciseId)?.name ?? t('common.unknownExercise')}
          history={history}
          opts={opts}
          unit={unit}
          update={update}
          onSetCompleted={onSetCompleted}
        />
      ))}
      <Button icon="add" label={t('workout.addExercise')} onPress={() => setPickerOpen(true)} testID="add-exercise" />
      <Field
        label={t('workout.workoutNote')}
        placeholder={t('workout.notePlaceholder')}
        value={session.note ?? ''}
        onChangeText={(v) => update((s) => setSessionNote(s, v))}
        multiline
        style={{ minHeight: 70, paddingTop: 10, textAlignVertical: 'top' }}
        maxLength={1000}
      />
      <ExercisePicker
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(ids) => {
          setPickerOpen(false);
          update((s) => ids.reduce((acc, id) => addExercise(acc, id, history), s));
        }}
      />
    </View>
  );
}

const ExerciseCard = memo(function ExerciseCard({
  ex,
  index,
  count,
  name,
  history,
  opts,
  unit,
  update,
  onSetCompleted,
}: {
  ex: SessionExercise;
  index: number;
  count: number;
  name: string;
  history: WorkoutSession[];
  opts: { excludeSessionId: ID; before: number };
  unit: WeightUnit;
  update: Update;
  onSetCompleted?: () => void;
}) {
  const th = useTheme();
  const [noteOpen, setNoteOpen] = useState(!!ex.note);
  const prev = useMemo(() => lastPerformance(history, ex.exerciseId, opts), [history, ex.exerciseId, opts]);
  const bests = useMemo(() => personalBests(history, ex.exerciseId, opts), [history, ex.exerciseId, opts]);

  return (
    <Card>
      <View style={styles.exHeader}>
        <Text accessibilityRole="header" style={[styles.exName, { color: th.text }]}>
          {name}
        </Text>
        <IconButton icon="chevron-up" label={`${t('common.moveUp')}: ${name}`} disabled={index === 0} onPress={() => update((s) => moveExercise(s, index, index - 1))} />
        <IconButton icon="chevron-down" label={`${t('common.moveDown')}: ${name}`} disabled={index === count - 1} onPress={() => update((s) => moveExercise(s, index, index + 1))} />
        <IconButton
          icon="trash-outline"
          label={`${t('workout.removeExercise')}: ${name}`}
          color={th.danger}
          onPress={async () => {
            const hasData = ex.sets.some((x) => x.completed);
            if (!hasData || (await confirmDestructive(t('workout.removeExerciseTitle'), t('workout.removeExerciseMessage', { name }), t('common.remove')))) {
              update((s) => removeExercise(s, ex.id));
            }
          }}
        />
      </View>
      <Text style={[styles.prev, { color: th.textMuted }]}>
        {prev ? t('workout.lastTime', { date: formatDate(prev.date), sets: formatSetsShort(prev.sets, unit) }) : t('workout.firstTime')}
      </Text>
      <View style={styles.tableHead} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Text style={[styles.th, { color: th.textMuted, width: 34 }]}>{t('workout.set')}</Text>
        <Text style={[styles.th, { color: th.textMuted, flex: 1 }]}>{t('workout.weight', { unit })}</Text>
        <Text style={[styles.th, { color: th.textMuted, flex: 1 }]}>{t('workout.reps')}</Text>
        <View style={{ width: TOUCH * 2 + 4 }} />
      </View>
      {ex.sets.map((set, i) => (
        <SetRow
          key={`${set.id}-${unit}`}
          set={set}
          n={i + 1}
          unit={unit}
          bests={bests}
          prevSet={prev?.sets[i]}
          onPatch={(patch) => update((s) => updateSet(s, ex.id, set.id, patch))}
          onToggle={() => {
            if (!set.completed) onSetCompleted?.();
            update((s) => toggleSetCompleted(s, ex.id, set.id));
          }}
          onDelete={() => update((s) => deleteSet(s, ex.id, set.id))}
        />
      ))}
      <View style={styles.row}>
        <Button compact variant="secondary" icon="add" label={t('workout.addSet')} onPress={() => update((s) => addSet(s, ex.id))} style={{ flex: 1, marginRight: 8 }} accessibilityLabel={`${t('workout.addSet')}: ${name}`} />
        <Button compact variant="ghost" icon="create-outline" label={t('workout.exerciseNote')} onPress={() => setNoteOpen((v) => !v)} />
      </View>
      {noteOpen && (
        <Field
          label={`${t('workout.exerciseNote')}: ${name}`}
          placeholder={t('workout.notePlaceholder')}
          value={ex.note ?? ''}
          onChangeText={(v) => update((s) => setExerciseNote(s, ex.id, v))}
          maxLength={500}
        />
      )}
    </Card>
  );
});

const SetRow = memo(function SetRow({
  set,
  n,
  unit,
  bests,
  prevSet,
  onPatch,
  onToggle,
  onDelete,
}: {
  set: SetEntry;
  n: number;
  unit: WeightUnit;
  bests: PersonalBests;
  prevSet?: SetEntry;
  onPatch: (p: Partial<SetEntry>) => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const th = useTheme();
  const [weightText, setWeightText] = useState(set.weightKg == null ? '' : formatWeight(set.weightKg, unit, false));
  const [repsText, setRepsText] = useState(set.reps == null ? '' : String(set.reps));
  // If the stored value changes from elsewhere (e.g. sync), show it unless the text already means it.
  const [seen, setSeen] = useState({ w: set.weightKg, r: set.reps });
  if (seen.w !== set.weightKg || seen.r !== set.reps) {
    setSeen({ w: set.weightKg, r: set.reps });
    const typedW = parseDecimal(weightText);
    const typedKg = typedW == null ? null : unitToKg(typedW, unit);
    const sameW = typedKg == null || set.weightKg == null ? typedKg === set.weightKg : Math.abs(typedKg - set.weightKg) < 1e-6;
    if (!sameW) setWeightText(set.weightKg == null ? '' : formatWeight(set.weightKg, unit, false));
    if (parseReps(repsText) !== set.reps) setRepsText(set.reps == null ? '' : String(set.reps));
  }
  const records = recordsBeaten(set, bests);
  const prevLabel = prevSet ? `${t('workout.previous')}: ${formatWeight(prevSet.weightKg, unit)} × ${prevSet.reps ?? '–'}` : undefined;

  return (
    <View style={[styles.setRow, set.completed && { backgroundColor: th.dark ? '#12301D' : '#E5F4EA' }]}>
      <Text style={[styles.setNo, { color: th.text }]} accessibilityLabel={t('workout.setLabel', { n })}>
        {n}
      </Text>
      <TextInput
        value={weightText}
        onChangeText={(v) => {
          setWeightText(v);
          const num = parseDecimal(v);
          if (v.trim() === '' || num != null) onPatch({ weightKg: num == null ? null : unitToKg(num, unit) });
        }}
        keyboardType="decimal-pad"
        inputMode="decimal"
        selectTextOnFocus
        placeholder={prevSet ? formatWeight(prevSet.weightKg, unit, false) : '0'}
        placeholderTextColor={th.textMuted}
        accessibilityLabel={`${t('workout.setLabel', { n })}, ${t('workout.weight', { unit })}`}
        accessibilityHint={prevLabel}
        style={[styles.input, { color: th.text, borderColor: th.border, backgroundColor: th.inputBg }]}
      />
      <TextInput
        value={repsText}
        onChangeText={(v) => {
          setRepsText(v);
          const num = parseReps(v);
          if (v.trim() === '' || num != null) onPatch({ reps: num });
        }}
        keyboardType="number-pad"
        inputMode="numeric"
        selectTextOnFocus
        placeholder={prevSet?.reps != null ? String(prevSet.reps) : '0'}
        placeholderTextColor={th.textMuted}
        accessibilityLabel={`${t('workout.setLabel', { n })}, ${t('workout.reps')}`}
        accessibilityHint={prevLabel}
        style={[styles.input, { color: th.text, borderColor: th.border, backgroundColor: th.inputBg }]}
      />
      <Pressable
        onPress={onToggle}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: set.completed }}
        accessibilityLabel={set.completed ? t('workout.markNotDone', { n }) : t('workout.markDone', { n })}
        style={[styles.check, { borderColor: set.completed ? th.success : th.border, backgroundColor: set.completed ? th.success : th.card }]}
        testID={`set-check-${n}`}
      >
        <Ionicons name={set.completed ? 'checkmark' : 'checkmark-outline'} size={28} color={set.completed ? th.onSuccess : th.textMuted} />
      </Pressable>
      <IconButton icon="close" label={t('workout.deleteSet', { n })} onPress={onDelete} color={th.textMuted} />
      {records.length > 0 && (
        <View style={[styles.record, { borderColor: th.text }]} accessibilityLiveRegion="polite">
          <Ionicons name="trophy" size={16} color={th.text} />
          <Text style={{ color: th.text, fontWeight: '700', marginLeft: 6, fontSize: 14 }}>
            {t('workout.newRecord')}: {records.map((r) => t(r === 'weight' ? 'workout.recordWeight' : r === 'reps' ? 'workout.recordReps' : 'workout.recordE1rm')).join(', ')}
          </Text>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  exHeader: { flexDirection: 'row', alignItems: 'center' },
  exName: { flex: 1, fontSize: 19, fontWeight: '700' },
  prev: { fontSize: 14, marginBottom: 8 },
  tableHead: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  th: { fontSize: 13, fontWeight: '600' },
  setRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', paddingVertical: 4, borderRadius: 10, paddingHorizontal: 2 },
  setNo: { width: 32, fontSize: 18, fontWeight: '700', textAlign: 'center' },
  input: { flex: 1, minHeight: TOUCH, borderWidth: 1.5, borderRadius: 10, fontSize: 20, textAlign: 'center', marginRight: 8, minWidth: 0 },
  check: { width: TOUCH + 4, height: TOUCH, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  record: { flexBasis: '100%', flexDirection: 'row', alignItems: 'center', marginTop: 4, marginLeft: 32, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
});
