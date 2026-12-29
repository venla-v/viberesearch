import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { beatenRecords, exerciseHistory, lastPerformance, personalBests, type PRKind } from '../core/history';
import type { SetEntry, WeightUnit, Workout, WorkoutExercise } from '../core/types';
import { formatWeight, kgToUnit, parseRepsInput, parseWeightInput, roundForDisplay } from '../core/units';
import * as W from '../core/workout';
import { formatDate, strings } from '../i18n';
import { exerciseName, useStore } from '../store/store';
import { Button, Card, IconButton, Small } from './components';
import { confirm } from './dialogs';
import { TOUCH, useTheme } from './theme';
import { showToast } from './toast';

const s = strings.workout;

export type Updater = (fn: (w: Workout, c: W.Ctx) => Workout) => void;

interface Props {
  workout: Workout;
  update: Updater;
  unit: WeightUnit;
  /** Live session: show personal-best badges and call onSetCompleted. */
  live?: boolean;
  onSetCompleted?: () => void;
  onAddExercise: () => void;
}

/** Exercise list with set logging, shared by the active workout and history editing. */
export function WorkoutEditor({ workout, update, unit, live, onSetCompleted, onAddExercise }: Props) {
  const all = useStore((st) => st.workouts);
  // Previous results come only from workouts before this one (FR-18).
  const history = useMemo(
    () => all.filter((w) => w.id !== workout.id && w.startedAt < workout.startedAt),
    [all, workout.id, workout.startedAt],
  );
  const count = workout.exercises.length;
  return (
    <View>
      {count === 0 ? <Small style={{ marginBottom: 12 }}>{s.empty}</Small> : null}
      {workout.exercises.map((e, i) => (
        <ExerciseCard
          key={e.key}
          ex={e}
          index={i}
          count={count}
          history={history}
          update={update}
          unit={unit}
          live={!!live}
          onSetCompleted={onSetCompleted}
        />
      ))}
      <Button testID="add-exercise" icon="add" variant="secondary" label={s.addExercise} onPress={onAddExercise} />
    </View>
  );
}

const ExerciseCard = memo(function ExerciseCard({
  ex,
  index,
  count,
  history,
  update,
  unit,
  live,
  onSetCompleted,
}: {
  ex: WorkoutExercise;
  index: number;
  count: number;
  history: Workout[];
  update: Updater;
  unit: WeightUnit;
  live: boolean;
  onSetCompleted?: () => void;
}) {
  const theme = useTheme();
  const custom = useStore((st) => st.customExercises);
  const name = exerciseName({ customExercises: custom }, ex.exerciseId);
  const prev = useMemo(() => lastPerformance(history, ex.exerciseId), [history, ex.exerciseId]);
  const bests = useMemo(() => personalBests(exerciseHistory(history, ex.exerciseId)), [history, ex.exerciseId]);
  const [showNote, setShowNote] = useState(!!ex.note);

  const remove = async () => {
    const hasData = ex.sets.some((x) => x.reps != null || x.weight != null);
    if (hasData) {
      const ok = await confirm({
        title: s.removeExercise,
        message: s.removeExerciseConfirm(name),
        confirmLabel: strings.common.remove,
        cancelLabel: strings.common.cancel,
        destructive: true,
      });
      if (!ok) return;
    }
    update((w, c) => W.removeExercise(w, c, ex.key));
  };

  const deleteSet = (set: SetEntry, i: number) => {
    update((w, c) => W.deleteSet(w, c, ex.key, set.id));
    showToast(s.setDeleted, () => update((w, c) => W.restoreSet(w, c, ex.key, set, i)));
  };

  return (
    <Card style={{ paddingHorizontal: 12 }}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${name}. ${strings.exercise.viewHistory}`}
          onPress={() => router.push(`/exercise/${ex.exerciseId}`)}
          style={{ flex: 1, minHeight: TOUCH, justifyContent: 'center' }}
        >
          <Text style={[styles.title, { color: theme.primary }]}>{name}</Text>
        </Pressable>
        <IconButton icon="chatbox-ellipses-outline" label={s.note} onPress={() => setShowNote((v) => !v)} />
        <IconButton icon="arrow-up" label={`${strings.common.moveUp}: ${name}`} disabled={index === 0} onPress={() => update((w, c) => W.moveExercise(w, c, ex.key, -1))} />
        <IconButton icon="arrow-down" label={`${strings.common.moveDown}: ${name}`} disabled={index === count - 1} onPress={() => update((w, c) => W.moveExercise(w, c, ex.key, 1))} />
        <IconButton icon="trash-outline" color={theme.danger} label={`${s.removeExercise}: ${name}`} onPress={remove} />
      </View>

      <Small style={{ marginBottom: 8 }}>
        {prev
          ? `${s.lastTime(formatDate(prev.startedAt, { day: 'numeric', month: 'short' }))}: ${prev.sets
              .map((x) => `${formatWeight(x.weight, unit, false)}×${x.reps ?? '–'}`)
              .join(', ')} ${unit}`
          : s.firstTime}
      </Small>

      {showNote ? (
        <NoteInput
          value={ex.note ?? ''}
          label={`${s.note}: ${name}`}
          onChange={(note) => update((w, c) => W.setExerciseNote(w, c, ex.key, note))}
        />
      ) : null}

      <View style={styles.colHeader} importantForAccessibility="no-hide-descendants">
        <Text style={[styles.colSet, styles.colText, { color: theme.muted }]}>{s.set}</Text>
        <Text style={[styles.colPrev, styles.colText, { color: theme.muted }]}>{s.previous}</Text>
        <Text style={[styles.colInput, styles.colText, { color: theme.muted }]}>{unit}</Text>
        <Text style={[styles.colInput, styles.colText, { color: theme.muted }]}>{s.reps}</Text>
        <View style={{ width: TOUCH * 2 }} />
      </View>

      {ex.sets.map((set, i) => {
        const p = prev?.sets[i];
        const prs = live && set.completed ? beatenRecords(set, bests, !!prev) : [];
        return (
          <SetRow
            key={set.id}
            n={i + 1}
            set={set}
            unit={unit}
            previous={p ? `${formatWeight(p.weight, unit, false)}×${p.reps ?? '–'}` : '–'}
            prs={prs}
            onChange={(patch) => update((w, c) => W.updateSet(w, c, ex.key, set.id, patch))}
            onToggle={() => {
              update((w, c) => W.toggleSetCompleted(w, c, ex.key, set.id));
              if (!set.completed) onSetCompleted?.();
            }}
            onDelete={() => deleteSet(set, i)}
          />
        );
      })}

      <Button
        compact
        variant="ghost"
        icon="add-circle-outline"
        label={s.addSet}
        accessibilityLabel={`${s.addSet}: ${name}`}
        onPress={() => update((w, c) => W.addSet(w, c, ex.key))}
        style={{ alignSelf: 'flex-start', marginTop: 4 }}
      />
    </Card>
  );
});

function NoteInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const theme = useTheme();
  return (
    <TextInput
      accessibilityLabel={label}
      value={value}
      onChangeText={(v) => onChange(v.slice(0, 500))}
      placeholder={s.notePlaceholder}
      placeholderTextColor={theme.muted}
      multiline
      style={[styles.note, { color: theme.text, borderColor: theme.border, backgroundColor: theme.bg }]}
    />
  );
}

export { NoteInput };

function toText(kg: number | null, unit: WeightUnit): string {
  return kg == null ? '' : String(roundForDisplay(kgToUnit(kg, unit), 2));
}

const SetRow = memo(function SetRow({
  n,
  set,
  unit,
  previous,
  prs,
  onChange,
  onToggle,
  onDelete,
}: {
  n: number;
  set: SetEntry;
  unit: WeightUnit;
  previous: string;
  prs: PRKind[];
  onChange: (patch: Partial<SetEntry>) => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const theme = useTheme();
  const [wText, setWText] = useState(() => toText(set.weight, unit));
  const [rText, setRText] = useState(() => (set.reps == null ? '' : String(set.reps)));
  const [wErr, setWErr] = useState(false);
  const [rErr, setRErr] = useState(false);
  const [lastUnit, setLastUnit] = useState(unit);
  if (lastUnit !== unit) {
    setLastUnit(unit);
    setWText(toText(set.weight, unit));
  }

  const done = set.completed;
  const rowBg = done ? (theme.dark ? '#13311F' : '#E7F6EC') : 'transparent';
  const prText = prs.length ? s.prLabel(prs.map((k) => s.prKinds[k]).join(', ')) : '';

  return (
    <View style={[styles.setRow, { backgroundColor: rowBg }]}>
      <View style={styles.colSet} accessible accessibilityLabel={`${s.set} ${n}${prText ? `. ${prText}` : ''}`}>
        <Text style={{ color: theme.text, fontWeight: '700', fontSize: 16 }}>{n}</Text>
        {prs.length ? (
          <View style={[styles.pr, { backgroundColor: theme.warning }]}>
            <Ionicons name="trophy" size={10} color={theme.dark ? '#000' : '#fff'} />
            <Text style={{ color: theme.dark ? '#000' : '#fff', fontSize: 10, fontWeight: '800' }}>{s.pr}</Text>
          </View>
        ) : null}
      </View>
      <Text style={[styles.colPrev, { color: theme.muted, fontSize: 14 }]} accessibilityLabel={`${s.previous}: ${previous}`}>
        {previous}
      </Text>
      <TextInput
        testID={`weight-${n}`}
        accessibilityLabel={s.weightLabel(n, unit)}
        value={wText}
        onChangeText={(t) => {
          setWText(t);
          const v = parseWeightInput(t, unit);
          const bad = v !== null && Number.isNaN(v);
          setWErr(bad);
          if (!bad) onChange({ weight: v });
        }}
        keyboardType="decimal-pad"
        inputMode="decimal"
        selectTextOnFocus
        placeholder="–"
        placeholderTextColor={theme.muted}
        style={[styles.colInput, styles.input, { color: theme.text, borderColor: wErr ? theme.danger : theme.border, backgroundColor: theme.card }]}
      />
      <TextInput
        testID={`reps-${n}`}
        accessibilityLabel={s.repsLabel(n)}
        value={rText}
        onChangeText={(t) => {
          setRText(t);
          const v = parseRepsInput(t);
          const bad = v !== null && Number.isNaN(v);
          setRErr(bad);
          if (!bad) onChange({ reps: v });
        }}
        keyboardType="number-pad"
        inputMode="numeric"
        selectTextOnFocus
        placeholder="–"
        placeholderTextColor={theme.muted}
        style={[styles.colInput, styles.input, { color: theme.text, borderColor: rErr ? theme.danger : theme.border, backgroundColor: theme.card }]}
      />
      <Pressable
        testID={`complete-${n}`}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={done ? s.uncompleteSet(n) : s.completeSet(n)}
        onPress={onToggle}
        style={[
          styles.check,
          { backgroundColor: done ? theme.success : theme.card, borderColor: done ? theme.success : theme.border },
        ]}
      >
        <Ionicons name={done ? 'checkmark' : 'checkmark-outline'} size={24} color={done ? theme.onSuccess : theme.muted} />
      </Pressable>
      <IconButton icon="close" size={20} label={`${s.deleteSet} ${n}`} color={theme.muted} onPress={onDelete} />
    </View>
  );
});

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  title: { fontSize: 18, fontWeight: '700' },
  colHeader: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  colText: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  colSet: { width: 40, alignItems: 'center' },
  colPrev: { flex: 1, minWidth: 56, paddingHorizontal: 4 },
  colInput: { width: 72, marginHorizontal: 3, textAlign: 'center' },
  setRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 8, paddingVertical: 4 },
  input: { minHeight: TOUCH, borderWidth: 1.5, borderRadius: 8, fontSize: 18, fontWeight: '600' },
  check: {
    width: TOUCH,
    height: TOUCH,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  pr: { flexDirection: 'row', alignItems: 'center', borderRadius: 4, paddingHorizontal: 3, marginTop: 2, gap: 1 },
  note: { minHeight: TOUCH, borderWidth: 1, borderRadius: 8, padding: 10, fontSize: 15, marginBottom: 8 },
});
