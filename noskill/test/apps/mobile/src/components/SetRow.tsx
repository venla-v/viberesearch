import { memo, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { displayWeight, parseNumberInput, unitToKg, type RecordKind, type WeightUnit, type WorkoutSet } from '@gym/core';
import { formatNumber } from '../lib/format';
import { TOUCH_LARGE, useTheme } from '../lib/theme';

interface Props {
  set: WorkoutSet;
  index: number;
  unit: WeightUnit;
  previous?: { reps: number; weightKg: number };
  records: RecordKind[];
  onChange: (id: string, patch: { reps?: number; weightKg?: number; completed?: boolean }) => void;
  onDelete: (id: string) => void;
}

/** One set: weight, reps and a large "done" button. Pre-filled, so logging is usually one tap (NFR-1). */
export const SetRow = memo(function SetRow({ set, index, unit, previous, records, onChange, onDelete }: Props) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [weight, setWeight] = useState(formatInput(displayWeight(set.weightKg, unit)));
  const [reps, setReps] = useState(String(set.reps));

  useEffect(() => setWeight(formatInput(displayWeight(set.weightKg, unit))), [set.weightKg, unit]);
  useEffect(() => setReps(String(set.reps)), [set.reps]);

  const parsed = () => {
    const w = parseNumberInput(weight);
    const r = parseNumberInput(reps);
    return {
      weightKg: w === null ? set.weightKg : unitToKg(w, unit),
      reps: r === null || !Number.isInteger(r) ? set.reps : r,
    };
  };

  const commit = () => {
    const p = parsed();
    if (Math.abs(p.weightKg - set.weightKg) > 1e-9 || p.reps !== set.reps) onChange(set.id, p);
  };

  const toggle = () => onChange(set.id, { ...parsed(), completed: !set.completed });
  const done = set.completed;
  const recordText = records.length ? t('workout.record', { kinds: records.map((k) => t(`workout.recordKind.${k}`)).join(', ') }) : null;

  return (
    <View>
      <Pressable
        onLongPress={() => onDelete(set.id)}
        accessibilityActions={[{ name: 'delete', label: t('workout.deleteSet') }]}
        onAccessibilityAction={(e) => e.nativeEvent.actionName === 'delete' && onDelete(set.id)}
        accessibilityHint={t('workout.setRowHint')}
        style={[styles.row, { backgroundColor: done ? theme.highlight : 'transparent', borderColor: theme.border }]}
      >
        <Text style={[styles.index, { color: theme.text }]} accessibilityLabel={t('workout.setNumber', { n: index + 1 })}>
          {index + 1}
        </Text>
        <Text style={[styles.prev, { color: theme.textMuted }]} numberOfLines={1} accessibilityLabel={previous ? t('workout.previousA11y', { weight: formatNumber(displayWeight(previous.weightKg, unit)), unit, reps: previous.reps }) : t('workout.noPrevious')}>
          {previous ? `${formatNumber(displayWeight(previous.weightKg, unit))}×${previous.reps}` : '–'}
        </Text>
        <TextInput
          value={weight}
          onChangeText={setWeight}
          onEndEditing={commit}
          keyboardType="decimal-pad"
          selectTextOnFocus
          accessibilityLabel={t('workout.weightA11y', { n: index + 1, unit })}
          style={[styles.input, { color: theme.text, backgroundColor: theme.inputBg, borderColor: theme.border }]}
          maxFontSizeMultiplier={1.4}
        />
        <TextInput
          value={reps}
          onChangeText={setReps}
          onEndEditing={commit}
          keyboardType="number-pad"
          selectTextOnFocus
          accessibilityLabel={t('workout.repsA11y', { n: index + 1 })}
          style={[styles.input, styles.reps, { color: theme.text, backgroundColor: theme.inputBg, borderColor: theme.border }]}
          maxFontSizeMultiplier={1.4}
        />
        <Pressable
          onPress={toggle}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: done }}
          accessibilityLabel={t('workout.completeA11y', { n: index + 1 })}
          hitSlop={6}
          style={[styles.check, { backgroundColor: done ? theme.success : theme.card, borderColor: done ? theme.success : theme.border }]}
        >
          <Text style={{ color: done ? theme.onSuccess : theme.textMuted, fontSize: 24, fontWeight: '900' }}>✓</Text>
        </Pressable>
      </Pressable>
      {recordText ? (
        <Text accessibilityLiveRegion="polite" style={{ color: theme.onHighlight, backgroundColor: theme.highlight, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 2 }}>
          🏆 {recordText}
        </Text>
      ) : null}
    </View>
  );
});

function formatInput(n: number): string {
  return String(n);
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 4, borderRadius: 10 },
  index: { width: 22, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  prev: { width: 64, fontSize: 14 },
  input: { flex: 1, minHeight: TOUCH_LARGE, borderWidth: 1, borderRadius: 10, fontSize: 20, textAlign: 'center', fontWeight: '600' },
  reps: { flex: 0.8 },
  check: { width: TOUCH_LARGE, height: TOUCH_LARGE, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
