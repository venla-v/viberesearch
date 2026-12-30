import { router } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { TextInput, View } from 'react-native';
import { lastPerformance, personalBests, recordsBeaten, type Bests, type Performance } from '@/core/history';
import type { Unit, Workout, WorkoutExercise, WorkoutSet } from '@/core/types';
import { formatNumber, kgToUnit, parseDecimal, parseReps, unitToKg } from '@/core/units';
import { addExercise, addSet, canComplete, completeSet, moveExercise, removeExercise, removeSet, setExerciseNote, updateSet } from '@/core/workout';
import { formatDate, t } from '@/i18n';
import { exerciseById, useApp } from '@/store/store';
import { radius, space, TOUCH, useTheme } from '@/theme';
import { ExercisePicker } from './ExercisePicker';
import { Icon } from './Icon';
import { NumberCell } from './NumberCell';
import { Button, Card, confirm, IconButton, Row, Text } from './ui';

type Edit = (fn: (w: Workout, now: number) => Workout) => void;

const fmtSet = (s: WorkoutSet, unit: Unit) =>
  `${s.reps ?? '–'} × ${s.weightKg == null ? '–' : formatNumber(kgToUnit(s.weightKg, unit), 1)}`;

/**
 * Shared editor for the active workout and for editing past workouts.
 * `history` is every finished workout; the one being edited is excluded from "previous".
 */
export function WorkoutEditor({
  workout, onEdit, history, onSetDone, testID,
}: { workout: Workout; onEdit: Edit; history: Workout[]; onSetDone?: () => void; testID?: string }) {
  const unit = useApp((s) => s.data.settings.settings.unit);
  const [picking, setPicking] = useState(false);
  const { c } = useTheme();

  return (
    <View style={{ gap: space.lg }} testID={testID}>
      {workout.exercises.length === 0 ? (
        <Card style={{ alignItems: 'center' }}>
          <Icon name="train" color={c.textMuted} size={32} />
          <Text variant="muted" style={{ textAlign: 'center' }}>{t('workout.empty')}</Text>
        </Card>
      ) : null}
      {workout.exercises.map((we, i) => (
        <ExerciseCard
          key={we.id}
          we={we}
          index={i}
          count={workout.exercises.length}
          workoutId={workout.id}
          history={history}
          unit={unit}
          onEdit={onEdit}
          onSetDone={onSetDone}
        />
      ))}
      <Button icon="add" title={t('workout.addExercise')} kind={workout.exercises.length ? 'secondary' : 'primary'} onPress={() => setPicking(true)} testID="add-exercise" />
      <ExercisePicker
        visible={picking}
        onClose={() => setPicking(false)}
        onPick={(e) => onEdit((w, now) => addExercise(w, e.id, history, now))}
      />
    </View>
  );
}

const ExerciseCard = memo(function ExerciseCard({
  we, index, count, workoutId, history, unit, onEdit, onSetDone,
}: { we: WorkoutExercise; index: number; count: number; workoutId: string; history: Workout[]; unit: Unit; onEdit: Edit; onSetDone?: () => void }) {
  const { c } = useTheme();
  const data = useApp((s) => s.data);
  const ex = exerciseById(data, we.exerciseId);
  const name = ex?.name ?? t('exercise.unknown');
  const prev = useMemo(() => lastPerformance(history, we.exerciseId, workoutId), [history, we.exerciseId, workoutId]);
  const bests = useMemo(() => personalBests(history, we.exerciseId, workoutId), [history, we.exerciseId, workoutId]);
  const [noteOpen, setNoteOpen] = useState(!!we.note);

  const update = useCallback((setId: string, patch: Partial<WorkoutSet>) => onEdit((w, now) => updateSet(w, we.id, setId, patch, now)), [onEdit, we.id]);

  async function remove() {
    if (await confirm(t('workout.removeExerciseTitle'), t('workout.removeExerciseBody', { name }), t('common.remove'))) {
      onEdit((w, now) => removeExercise(w, we.id, now));
    }
  }

  return (
    <Card testID={`exercise-card-${name}`}>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            variant="heading"
            role="link"
            onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: we.exerciseId } })}
          >
            {name}
          </Text>
          <PreviousSummary prev={prev} unit={unit} />
        </View>
        <IconButton icon="up" label={`${t('common.moveUp')}: ${name}`} disabled={index === 0} onPress={() => onEdit((w, now) => moveExercise(w, we.id, -1, now))} size={40} />
        <IconButton icon="down" label={`${t('common.moveDown')}: ${name}`} disabled={index === count - 1} onPress={() => onEdit((w, now) => moveExercise(w, we.id, 1, now))} size={40} />
        <IconButton icon="note" label={`${t('workout.note')}: ${name}`} onPress={() => setNoteOpen((v) => !v)} size={40} />
        <IconButton icon="trash" label={`${t('common.remove')}: ${name}`} onPress={remove} size={40} color={c.danger} />
      </Row>
      {noteOpen ? (
        <TextInput
          accessibilityLabel={`${t('workout.note')}: ${name}`}
          placeholder={t('workout.notePlaceholder')}
          placeholderTextColor={c.textMuted}
          value={we.note ?? ''}
          onChangeText={(v) => onEdit((w, now) => setExerciseNote(w, we.id, v, now))}
          maxLength={500}
          multiline
          style={{ minHeight: 44, color: c.text, backgroundColor: c.surface2, borderRadius: radius.sm, padding: space.sm, fontSize: 15 }}
        />
      ) : null}
      <Row style={{ paddingHorizontal: 2 }}>
        <Text variant="small" style={{ width: 34 }}>{t('workout.set')}</Text>
        <Text variant="small" style={{ flex: 1 }}>{t('workout.previous')}</Text>
        <Text variant="small" style={{ width: 72, textAlign: 'center' }}>{t('workout.weight', { unit })}</Text>
        <Text variant="small" style={{ width: 60, textAlign: 'center' }}>{t('workout.reps')}</Text>
        <Text variant="small" style={{ width: TOUCH, textAlign: 'center' }}>{t('workout.done')}</Text>
        <View style={{ width: 36 }} />
      </Row>
      {we.sets.map((s, i) => (
        <SetRow
          key={s.id}
          set={s}
          n={i + 1}
          prev={prev?.sets[i]}
          unit={unit}
          bests={bests}
          exerciseName={name}
          onChange={(patch) => update(s.id, patch)}
          onComplete={() => onEdit((w, now) => completeSet(w, we.id, s.id, now))}
          onDelete={() => onEdit((w, now) => removeSet(w, we.id, s.id, now))}
          onDone={onSetDone}
        />
      ))}
      <Button icon="add" title={t('workout.addSet')} kind="ghost" onPress={() => onEdit((w, now) => addSet(w, we.id, now))} accessibilityLabel={`${t('workout.addSet')}: ${name}`} testID={`add-set-${name}`} />
    </Card>
  );
});

function PreviousSummary({ prev, unit }: { prev: Performance | null; unit: Unit }) {
  if (!prev) return <Text variant="small">{t('workout.firstTime')}</Text>;
  const date = formatDate(prev.date, { day: 'numeric', month: 'short' });
  return <Text variant="small">{t('workout.lastTime', { date, sets: prev.sets.map((s) => fmtSet(s, unit)).join(', ') })} {unit}</Text>;
}

const SetRow = memo(function SetRow({
  set, n, prev, unit, bests, exerciseName, onChange, onComplete, onDelete, onDone,
}: {
  set: WorkoutSet; n: number; prev?: WorkoutSet; unit: Unit; bests: Bests; exerciseName: string;
  onChange: (p: Partial<WorkoutSet>) => void; onComplete: () => void; onDelete: () => void; onDone?: () => void;
}) {
  const { c } = useTheme();
  const records = recordsBeaten(set, bests);
  const formatW = useCallback((kg: number) => formatNumber(kgToUnit(kg, unit), 2), [unit]);
  const [hint, setHint] = useState(false);
  const label = `${exerciseName}, ${t('workout.setLabel', { n })}`;

  function toggle() {
    if (!set.completed && !canComplete(set)) {
      setHint(true);
      return;
    }
    setHint(false);
    if (set.completed) onChange({ completed: false });
    else {
      onComplete();
      onDone?.();
    }
  }

  return (
    <View style={{ gap: 2 }}>
      <Row style={{ paddingHorizontal: 2 }} testID={`set-row-${exerciseName}-${n}`}>
        <Text variant="number" style={{ width: 34 }}>{n}</Text>
        <Text variant="small" style={{ flex: 1 }} numberOfLines={1}>{prev ? fmtSet(prev, unit) : '–'}</Text>
        <NumberCell
          testID={`weight-${exerciseName}-${n}`}
          label={`${label}: ${t('workout.weight', { unit })}`}
          value={set.weightKg}
          decimal
          format={formatW}
          parse={(s) => { const v = parseDecimal(s); return v == null ? null : unitToKg(v, unit); }}
          onChange={(weightKg) => onChange({ weightKg })}
          done={set.completed}
        />
        <NumberCell
          testID={`reps-${exerciseName}-${n}`}
          label={`${label}: ${t('workout.reps')}`}
          value={set.reps}
          width={60}
          format={String}
          parse={parseReps}
          onChange={(reps) => { setHint(false); onChange(reps ? { reps } : { reps, completed: false }); }}
          done={set.completed}
        />
        <View style={{ width: TOUCH, alignItems: 'center' }}>
          <View
            style={{
              width: 44, height: 44, borderRadius: radius.sm, borderWidth: 2,
              borderColor: set.completed ? c.accent : c.border, backgroundColor: set.completed ? c.accent : 'transparent',
            }}
          >
            <IconButton
              testID={`done-${exerciseName}-${n}`}
              icon="check"
              label={set.completed ? t('workout.markNotDone', { n }) + ` (${exerciseName})` : t('workout.markDone', { n }) + ` (${exerciseName})`}
              selected={set.completed}
              color={set.completed ? c.onAccent : c.textMuted}
              onPress={toggle}
              size={40}
            />
          </View>
        </View>
        <IconButton icon="close" label={`${t('workout.deleteSet', { n })} (${exerciseName})`} onPress={onDelete} size={36} color={c.textMuted} />
      </Row>
      {hint ? <Text variant="small" role="alert" style={{ color: c.danger, paddingLeft: 36 }}>{t('workout.needReps')}</Text> : null}
      {records.length ? (
        <Row style={{ paddingLeft: 36, gap: 6 }} testID={`record-${exerciseName}-${n}`}>
          <Icon name="trophy" color={c.record} size={16} />
          <Text variant="small" style={{ color: c.record, fontWeight: '700' }}>
            {t('workout.record')}: {records.map((r) => t(r === 'weight' ? 'workout.recordWeight' : r === 'e1rm' ? 'workout.recordE1rm' : 'workout.recordReps')).join(', ')}
          </Text>
        </Row>
      ) : null}
    </View>
  );
});
