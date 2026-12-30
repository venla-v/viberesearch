import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Spacing, useTheme } from '@/constants/theme';
import { lastPerformance, summarizeSets } from '@/core/history';
import { estimate1RM, personalBests } from '@/core/strength';
import type { Session, WorkoutSet } from '@/core/types';
import { fromDisplay, toDisplay } from '@/core/units';
import { addSet, deleteSet, moveExercise, removeExercise, setExerciseNote, updateSet } from '@/core/workout';
import { t } from '@/i18n';
import { NumberField } from '@/number-field';
import { exerciseName } from '@/store';
import { useFormatWeight, useUnit } from '@/units';
import { Button, Card, IconButton, Input, Row, T } from '@/ui';

// Edits a workout: the one in progress or a past one. `history` excludes the session itself.
export function SessionEditor({ session, history, onChange, pickTarget }: {
  session: Session; history: Session[]; onChange: (s: Session) => void; pickTarget: string;
}) {
  const fmt = useFormatWeight();
  const date = (ms: number) => new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short' });

  return (
    <View style={{ gap: Spacing.four }}>
      {session.exercises.map((ex, i) => {
        const name = exerciseName(ex.exerciseId);
        const prev = lastPerformance(history, ex.exerciseId, session.startedAt);
        const best = personalBests(history.filter((h) => h.startedAt < session.startedAt), ex.exerciseId);
        return (
          <Card key={`${ex.exerciseId}-${i}`}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Pressable accessibilityRole="link" accessibilityHint={t('Opens the history of this exercise')} onPress={() => router.push(`/exercise/${ex.exerciseId}`)} style={{ flexShrink: 1 }}>
                <T kind="heading">{name}</T>
              </Pressable>
              <Row>
                <IconButton glyph="↑" label={t('Move {name} up', { name })} disabled={i === 0} onPress={() => onChange(moveExercise(session, i, -1))} />
                <IconButton glyph="↓" label={t('Move {name} down', { name })} disabled={i === session.exercises.length - 1} onPress={() => onChange(moveExercise(session, i, 1))} />
                <IconButton glyph="✕" label={t('Remove {name}', { name })} onPress={() => onChange(removeExercise(session, i))} />
              </Row>
            </Row>
            <T kind="secondary">
              {prev ? t('Last time ({date}): {sets}', { date: date(prev.session.startedAt), sets: summarizeSets(prev.sets, fmt) }) : t('First time logging this exercise.')}
            </T>
            {ex.sets.map((s, n) => (
              <SetRow
                key={s.id}
                index={n}
                set={s}
                best={best}
                onChange={(p) => onChange(updateSet(session, i, s.id, p))}
                onDelete={() => onChange(deleteSet(session, i, s.id))}
              />
            ))}
            <Button small title={t('Add set')} onPress={() => onChange(addSet(session, i))} accessibilityLabel={t('Add set to {name}', { name })} />
            <Input
              value={ex.note ?? ''}
              onChangeText={(note) => onChange(setExerciseNote(session, i, note))}
              placeholder={t('Note (optional)')}
              accessibilityLabel={t('Note for {name}', { name })}
              style={{ fontSize: 15, minHeight: 40 }}
            />
          </Card>
        );
      })}
      <Button title={t('Add exercise')} onPress={() => router.push(`/pick?target=${pickTarget}`)} />
    </View>
  );
}

function SetRow({ index, set, best, onChange, onDelete }: {
  index: number; set: WorkoutSet; best: { weight: number; e1rm: number }; onChange: (p: Partial<WorkoutSet>) => void; onDelete: () => void;
}) {
  const c = useTheme();
  const unit = useUnit();
  const label = t('Set {n}', { n: index + 1 });
  const record = set.done && best.weight > 0 && (set.weight > best.weight ? t('New best weight') : estimate1RM(set.weight, set.reps) > best.e1rm ? t('New best estimated 1RM') : null);
  return (
    <View style={{ gap: 2 }}>
      <Row gap={6} style={{ flexWrap: 'nowrap' }}>
        <Text style={{ color: c.textSecondary, width: 22, fontWeight: '700', fontSize: 16 }}>{index + 1}</Text>
        <NumberField decimals={false} label={t('{set} reps', { set: label })} value={set.reps} onChange={(v) => onChange({ reps: v ?? 0 })} style={{ flex: 1 }} />
        <Text style={{ color: c.textSecondary }}>×</Text>
        <NumberField label={t('{set} weight in {unit}', { set: label, unit })} value={toDisplay(set.weight, unit)} onChange={(v) => onChange({ weight: fromDisplay(v ?? 0, unit) })} style={{ flex: 1.3 }} />
        <Text style={{ color: c.textSecondary, width: 20 }}>{unit}</Text>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: set.done }}
          accessibilityLabel={t('{set} completed', { set: label })}
          onPress={() => onChange({ done: !set.done })}
          style={({ pressed }) => ({
            width: 52, height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1,
            backgroundColor: set.done ? c.done : 'transparent', borderWidth: 2, borderColor: set.done ? c.done : c.border,
          })}>
          <Text style={{ fontSize: 22, fontWeight: '800', color: set.done ? c.background : c.textSecondary }}>✓</Text>
        </Pressable>
        <IconButton glyph="✕" label={t('Delete {set}', { set: label })} onPress={onDelete} />
      </Row>
      {record ? <Text style={{ color: c.text, fontWeight: '700', marginLeft: 28 }}>★ {record}</Text> : null}
    </View>
  );
}
