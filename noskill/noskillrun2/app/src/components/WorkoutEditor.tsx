import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { lastPerformance, newBests, personalBests } from '../core/history';
import type { BestKind, Performance, PersonalBests } from '../core/history';
import type { LoggedSet, SessionExercise, Unit } from '../core/types';
import { formatWeight, kgToUnit, parseNumber, round, unitToKg } from '../core/units';
import { addExercise, addSet, moveExercise, removeExercise, removeSet, setExerciseNote, toggleSetCompleted, updateSet } from '../core/workout';
import { formatDate, t } from '../i18n';
import { useExerciseName, useUnit } from '../lib/hooks';
import { useData } from '../store/data';
import { space, TOUCH, useTheme } from '../theme';
import { confirm, prompt } from './Dialog';
import { ExercisePicker } from './ExercisePicker';
import { Button, Card, IconButton, Muted, Row } from './ui';

type HasExercises = { exercises: SessionExercise[] };

function NumInput({ value, onChange, label, decimals }: { value: number | null; onChange: (v: number | null) => void; label: string; decimals: number }) {
  const th = useTheme();
  const display = (v: number | null) => (v === null ? '' : String(round(v, decimals)));
  const [text, setText] = useState(display(value));
  const [prevValue, setPrevValue] = useState(value);
  // Follow outside changes (e.g. unit switch) without clobbering what the user is typing.
  if (value !== prevValue) {
    setPrevValue(value);
    const parsed = parseNumber(text);
    if (parsed === null ? value !== null : round(parsed, decimals) !== round(value ?? NaN, decimals)) setText(display(value));
  }
  return (
    <TextInput
      accessibilityLabel={label}
      value={text}
      onChangeText={(s) => {
        setText(s);
        onChange(parseNumber(s));
      }}
      selectTextOnFocus
      keyboardType="decimal-pad"
      inputMode="decimal"
      placeholder="–"
      placeholderTextColor={th.muted}
      style={[styles.num, { color: th.text, borderColor: th.border, backgroundColor: th.inputBg }]}
    />
  );
}

const SetRow = memo(function SetRow({
  set, index, unit, prev, bests, onUpdate, onToggle, onDelete,
}: {
  set: LoggedSet; index: number; unit: Unit; prev?: LoggedSet; bests: PersonalBests | null;
  onUpdate: (setId: string, patch: Partial<LoggedSet>) => void; onToggle: (setId: string) => void; onDelete: (setId: string) => void;
}) {
  const th = useTheme();
  const n = index + 1;
  const kinds: BestKind[] = set.completed ? newBests(set, bests) : [];
  const bestText = kinds.map((k) => t(k === 'weight' ? 'workout.bestWeight' : k === 'reps' ? 'workout.bestReps' : 'workout.bestE1rm')).join(', ');
  return (
    <View style={{ gap: 2 }}>
      <View style={[styles.setRow, set.completed && { backgroundColor: th.dark ? '#16301F' : '#E3F3E7' }]}>
        <Text style={[styles.setNo, { color: th.muted }]}>{n}</Text>
        <Text style={[styles.prev, { color: th.muted }]} numberOfLines={1} accessibilityLabel={prev ? `${t('workout.previous')}: ${formatWeight(prev.weightKg, unit)} × ${prev.reps}` : undefined}>
          {prev ? `${formatWeight(prev.weightKg, unit, false)}×${prev.reps ?? '–'}` : '–'}
        </Text>
        <NumInput
          label={`${t('workout.set')} ${n} ${t('workout.weight')} (${unit})`}
          value={set.weightKg === null ? null : kgToUnit(set.weightKg, unit)}
          decimals={2}
          onChange={(v) => onUpdate(set.id, { weightKg: v === null ? null : unitToKg(v, unit) })}
        />
        <NumInput label={`${t('workout.set')} ${n} ${t('workout.reps')}`} value={set.reps} decimals={0} onChange={(v) => onUpdate(set.id, { reps: v === null ? null : Math.round(v) })} />
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: set.completed }}
          accessibilityLabel={t(set.completed ? 'workout.markNotCompleted' : 'workout.markCompleted', { n })}
          onPress={() => onToggle(set.id)}
          style={[styles.check, { borderColor: set.completed ? th.success : th.border, backgroundColor: set.completed ? th.success : 'transparent' }]}
        >
          <Ionicons name="checkmark" size={26} color={set.completed ? th.onSuccess : th.muted} />
        </Pressable>
        <IconButton icon="trash-outline" size={20} color={th.muted} label={t('workout.deleteSet', { n })} onPress={() => onDelete(set.id)} />
      </View>
      {kinds.length ? (
        <View style={styles.pr} accessibilityLiveRegion="polite">
          <Ionicons name="trophy" size={16} color={th.warning} />
          <Text style={{ color: th.warning, fontWeight: '700', fontSize: 14 }}>
            {t('workout.newBest')}: {bestText}
          </Text>
        </View>
      ) : null}
    </View>
  );
});

function ExerciseCard<T extends HasExercises>({
  row, index, count, unit, prev, bests, onChange, onSetCompleted, mode,
}: {
  row: SessionExercise; index: number; count: number; unit: Unit; prev: Performance | null; bests: PersonalBests | null;
  onChange: (fn: (w: T) => T) => void; onSetCompleted?: () => void; mode: 'active' | 'edit';
}) {
  const th = useTheme();
  const router = useRouter();
  const name = useExerciseName()(row.exerciseId);
  const onUpdate = (setId: string, patch: Partial<LoggedSet>) => onChange((w) => updateSet(w, row.id, setId, patch));
  const onToggle = (setId: string) => {
    const wasCompleted = row.sets.find((s) => s.id === setId)?.completed;
    onChange((w) => toggleSetCompleted(w, row.id, setId));
    if (!wasCompleted) onSetCompleted?.();
  };
  const onDelete = (setId: string) => onChange((w) => removeSet(w, row.id, setId));
  return (
    <Card style={{ gap: space.sm }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t('history.viewExercise', { name })}
          onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: row.exerciseId } })}
          style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}
        >
          <Text style={{ color: th.primary, fontSize: 18, fontWeight: '700' }}>{name}</Text>
        </Pressable>
        <IconButton icon="arrow-up" label={`${t('common.moveUp')}: ${name}`} disabled={index === 0} onPress={() => onChange((w) => moveExercise(w, row.id, -1))} />
        <IconButton icon="arrow-down" label={`${t('common.moveDown')}: ${name}`} disabled={index === count - 1} onPress={() => onChange((w) => moveExercise(w, row.id, 1))} />
        <IconButton
          icon="create-outline"
          label={`${t('workout.addNote')}: ${name}`}
          onPress={async () => {
            const note = await prompt(t('workout.exerciseNote'), name, row.note ?? '');
            if (note !== null) onChange((w) => setExerciseNote(w, row.id, note.trim()));
          }}
        />
        <IconButton
          icon="close-circle-outline"
          color={th.danger}
          label={`${t('workout.removeExercise')}: ${name}`}
          onPress={async () => {
            const hasData = row.sets.some((s) => s.completed);
            if (!hasData || (await confirm(t('workout.removeExercise'), t('workout.removeExerciseConfirm', { name }), t('common.remove'))))
              onChange((w) => removeExercise(w, row.id));
          }}
        />
      </Row>
      {mode === 'active' || prev ? (
        <Muted>
          {prev
            ? `${t('workout.lastTime', { date: formatDate(prev.date) })} ${prev.sets.map((s) => `${formatWeight(s.weightKg, unit)} × ${s.reps}`).join(', ')}`
            : t('workout.firstTime')}
        </Muted>
      ) : null}
      {row.note ? <Text style={{ color: th.text, fontStyle: 'italic' }}>“{row.note}”</Text> : null}
      <View style={styles.setRow} importantForAccessibility="no-hide-descendants">
        <Text style={[styles.setNo, styles.head, { color: th.muted }]}>#</Text>
        <Text style={[styles.prev, styles.head, { color: th.muted }]}>{t('workout.previous')}</Text>
        <Text style={[styles.numHead, { color: th.muted }]}>{unit}</Text>
        <Text style={[styles.numHead, { color: th.muted }]}>{t('workout.reps')}</Text>
        <View style={{ width: TOUCH + 44 }} />
      </View>
      {row.sets.map((s, i) => (
        <SetRow
          key={s.id}
          set={s}
          index={i}
          unit={unit}
          prev={prev?.sets[i]}
          bests={bests}
          onUpdate={onUpdate}
          onToggle={onToggle}
          onDelete={onDelete}
        />
      ))}
      <Button small kind="secondary" icon="add" title={t('workout.addSet')} accessibilityLabel={`${t('workout.addSet')}: ${name}`} onPress={() => onChange((w) => addSet(w, row.id))} />
    </Card>
  );
}

/** Shared editor for the active workout and for editing a past workout. */
export function WorkoutEditor<T extends HasExercises>({
  workout, onChange, excludeSessionId, before, onSetCompleted, mode,
}: {
  workout: T; onChange: (fn: (w: T) => T) => void; excludeSessionId: string; before?: number; onSetCompleted?: () => void; mode: 'active' | 'edit';
}) {
  const sessions = useData((s) => s.sessions);
  const unit = useUnit();
  const [picking, setPicking] = useState(false);
  const exerciseIds = workout.exercises.map((e) => e.exerciseId).join(',');
  const lookup = useMemo(() => {
    const ids = [...new Set(exerciseIds.split(',').filter(Boolean))];
    return Object.fromEntries(
      ids.map((id) => [id, { prev: lastPerformance(id, sessions, { excludeSessionId, before }), bests: personalBests(id, sessions, { excludeSessionId, before }) }]),
    );
  }, [exerciseIds, sessions, excludeSessionId, before]);

  return (
    <View style={{ gap: space.lg }}>
      {workout.exercises.length === 0 ? <Muted>{t('workout.empty')}</Muted> : null}
      {workout.exercises.map((row, i) => (
        <ExerciseCard<T>
          key={row.id}
          row={row}
          index={i}
          count={workout.exercises.length}
          unit={unit}
          prev={lookup[row.exerciseId]?.prev ?? null}
          bests={lookup[row.exerciseId]?.bests ?? null}
          onChange={onChange}
          onSetCompleted={onSetCompleted}
          mode={mode}
        />
      ))}
      <Button icon="add-circle-outline" title={t('workout.addExercise')} onPress={() => setPicking(true)} testID="add-exercise" />
      <ExercisePicker
        visible={picking}
        onClose={() => setPicking(false)}
        onPick={(exerciseId) => onChange((w) => addExercise(w, exerciseId, useData.getState().sessions, excludeSessionId))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, paddingVertical: 2 },
  setNo: { width: 22, textAlign: 'center', fontSize: 15, fontWeight: '700' },
  prev: { width: 64, fontSize: 13 },
  head: { fontSize: 12, fontWeight: '700' },
  numHead: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700' },
  num: { flex: 1, minWidth: 56, minHeight: TOUCH, borderWidth: 1, borderRadius: 10, textAlign: 'center', fontSize: 18, fontWeight: '600' },
  check: { width: TOUCH, height: TOUCH, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  pr: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 28 },
});
