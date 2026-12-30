// Exercise cards with set rows; shared by the active workout (FR-8..10, FR-18) and history editing (FR-21).
import { Link } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { formatShortDate, t } from '@/i18n';
import { isPersonalBest, lastPerformance, personalBests } from '@/lib/history';
import type { Unit, Workout, WorkoutExercise, WorkoutSet } from '@/lib/types';
import { formatWeight, fromDisplay, parseNumber } from '@/lib/units';
import { addSet, moveExercise, removeExercise, removeSet, setExerciseNote, updateSet } from '@/lib/workout';
import { exerciseById, live, useStore } from '@/store/store';
import { Card, IconButton, Input, NumberField, Row, T, Button } from './components';
import { useColors } from './theme';

const setText = (s: WorkoutSet, unit: Unit) => `${formatWeight(s.weight, unit) || '–'}×${s.reps ?? '–'}`;

export function WorkoutEditor({ workout, onChange, showPrevious }: {
  workout: Workout; onChange: (w: Workout) => void; showPrevious: boolean;
}) {
  const workoutsMap = useStore((s) => s.workouts);
  const history = useMemo(() => live(workoutsMap), [workoutsMap]);
  return (
    <>
      {workout.exercises.map((e, i) => (
        <ExerciseCard key={e.id} we={e} index={i} count={workout.exercises.length} workout={workout}
          onChange={onChange} history={history} showPrevious={showPrevious} />
      ))}
    </>
  );
}

function ExerciseCard({ we, index, count, workout, onChange, history, showPrevious }: {
  we: WorkoutExercise; index: number; count: number; workout: Workout; onChange: (w: Workout) => void;
  history: Workout[]; showPrevious: boolean;
}) {
  const c = useColors();
  const unit = useStore((s) => s.settings.unit);
  const name = exerciseById(we.exerciseId)?.name ?? t('common.unknownExercise');
  const prev = useMemo(() => (showPrevious ? lastPerformance(history, we.exerciseId, workout.id) : null), [history, we.exerciseId, workout.id, showPrevious]);
  const bests = useMemo(() => personalBests(history, we.exerciseId, workout.id), [history, we.exerciseId, workout.id]);
  const { width } = useWindowDimensions();
  const prevColumn = showPrevious && width >= 520;

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <Link href={{ pathname: '/exercise/[id]', params: { id: we.exerciseId } }} accessibilityHint={t('workout.history')}>
          <T v="h2" style={{ color: c.primary, flexShrink: 1 }}>{name}</T>
        </Link>
        <Row style={{ flexWrap: 'nowrap', gap: 4 }}>
          {index > 0 && <IconButton icon="arrow-up" label={t('common.moveUp', { name })} onPress={() => onChange(moveExercise(workout, we.id, -1))} />}
          {index < count - 1 && <IconButton icon="arrow-down" label={t('common.moveDown', { name })} onPress={() => onChange(moveExercise(workout, we.id, 1))} />}
          <IconButton icon="trash-outline" color={c.danger} label={t('common.remove', { name })} onPress={() => onChange(removeExercise(workout, we.id))} />
        </Row>
      </Row>
      {showPrevious && (
        <T v="muted">
          {prev ? t('workout.lastTime', { date: formatShortDate(prev.workout.startedAt), sets: prev.sets.map((s) => setText(s, unit)).join(', ') }) : t('workout.firstTime')}
        </T>
      )}
      <View style={styles.headRow}>
        <T v="small" style={styles.colSet}>{t('workout.set')}</T>
        {prevColumn && <T v="small" style={styles.colPrev}>{t('workout.previous')}</T>}
        <T v="small" style={styles.colNum}>{unit}</T>
        <T v="small" style={styles.colNum}>{t('workout.reps')}</T>
      </View>
      {we.sets.map((s, i) => {
        const pr = isPersonalBest(s, bests);
        const n = i + 1;
        return (
          <View key={s.id} style={[styles.setRow, s.completed && { backgroundColor: c.chip }]}>
            <View style={styles.colSet}>
              <T v="label" style={{ textAlign: 'center' }}>{n}</T>
              {pr && <T v="small" accessibilityLabel={t('workout.prLabel')} style={{ color: c.success, fontWeight: '700', textAlign: 'center' }}>{t('workout.pr')}</T>}
            </View>
            {prevColumn && <T v="small" style={styles.colPrev}>{prev?.sets[i] ? setText(prev.sets[i], unit) : '–'}</T>}
            <View style={styles.colNum}>
              <NumberField label={`${t('workout.weight', { unit })}, ${t('workout.set')} ${n}`} width={66} value={formatWeight(s.weight, unit)}
                onChange={(txt) => { const v = parseNumber(txt); onChange(updateSet(workout, we.id, s.id, { weight: v == null ? null : fromDisplay(v, unit) })); }} />
            </View>
            <View style={styles.colNum}>
              <NumberField label={`${t('workout.reps')}, ${t('workout.set')} ${n}`} decimals={false} width={66} value={s.reps == null ? '' : String(s.reps)}
                onChange={(txt) => { const v = parseNumber(txt); onChange(updateSet(workout, we.id, s.id, { reps: v == null ? null : Math.round(v) })); }} />
            </View>
            <IconButton icon="checkmark" active={s.completed} size={48}
              label={s.completed ? t('workout.markNotDone', { n }) : t('workout.markDone', { n })}
              onPress={() => onChange(updateSet(workout, we.id, s.id, { completed: !s.completed }))} />
            <IconButton icon="close" size={34} color={c.muted} label={t('workout.deleteSet', { n })} onPress={() => onChange(removeSet(workout, we.id, s.id))} />
          </View>
        );
      })}
      <Button icon="add" label={t('workout.addSet')} onPress={() => onChange(addSet(workout, we.id, !showPrevious))} />
      <Input label={t('workout.exerciseNote')} value={we.note ?? ''} onChangeText={(v) => onChange(setExerciseNote(workout, we.id, v))} />
    </Card>
  );
}

const styles = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, padding: 4 },
  colSet: { width: 30, textAlign: 'center', alignItems: 'center' },
  colPrev: { width: 70 },
  colNum: { width: 66, alignItems: 'center', textAlign: 'center' },
});
