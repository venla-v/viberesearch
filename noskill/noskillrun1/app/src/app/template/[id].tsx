import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import type { TemplateExercise, WeightUnit } from '../../core/types';
import { kgToUnit, parseRepsInput, parseWeightInput, roundForDisplay } from '../../core/units';
import * as W from '../../core/workout';
import { strings } from '../../i18n';
import { actions, exerciseName, useStore } from '../../store/store';
import { Body, Button, Card, Field, Gap, IconButton, Screen, Small } from '../../ui/components';
import { confirm } from '../../ui/dialogs';
import { TOUCH, useTheme } from '../../ui/theme';
import { showToast } from '../../ui/toast';

const s = strings.templates;

export default function TemplateEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useStore((st) => st.templates.find((x) => x.id === id && !x.deletedAt));
  const custom = useStore((st) => st.customExercises);
  const unit = useStore((st) => st.settings.unit);
  const active = useStore((st) => st.active);
  const theme = useTheme();
  const [name, setName] = useState(t?.name ?? '');

  if (!t) {
    return (
      <Screen>
        <Body>{s.notFound}</Body>
        <Gap />
        <Button label={strings.common.back} onPress={() => router.replace('/templates')} />
      </Screen>
    );
  }

  const update = (fn: Parameters<typeof actions.updateTemplate>[1]) => actions.updateTemplate(t.id, fn);

  const remove = async () => {
    const ok = await confirm({
      title: s.deleteConfirmTitle,
      message: s.deleteConfirm(t.name),
      confirmLabel: strings.common.delete,
      cancelLabel: strings.common.cancel,
      destructive: true,
    });
    if (!ok) return;
    actions.deleteTemplate(t.id);
    showToast(s.deleted, () => actions.restoreTemplate(t));
    router.back();
  };

  return (
    <>
      <Stack.Screen options={{ title: t.name }} />
      <Screen>
        <Field
          testID="template-name"
          label={strings.templates.newName}
          value={name}
          onChangeText={(v) => {
            setName(v);
            if (v.trim()) update((tt, c) => W.renameTemplate(tt, c, v));
          }}
          error={name.trim() ? null : 'Template name is required'}
        />

        {t.exercises.length === 0 ? <Small style={{ marginBottom: 12 }}>{s.noExercises}</Small> : null}
        {t.exercises.map((e, i) => {
          const exName = exerciseName({ customExercises: custom }, e.exerciseId);
          return (
            <Card key={e.key} style={{ paddingVertical: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={{ flex: 1, color: theme.text, fontSize: 17, fontWeight: '700' }}>{`${i + 1}. ${exName}`}</Text>
                <IconButton icon="arrow-up" label={`${strings.common.moveUp}: ${exName}`} disabled={i === 0} onPress={() => update((tt, c) => W.templateMoveExercise(tt, c, e.key, -1))} />
                <IconButton
                  icon="arrow-down"
                  label={`${strings.common.moveDown}: ${exName}`}
                  disabled={i === t.exercises.length - 1}
                  onPress={() => update((tt, c) => W.templateMoveExercise(tt, c, e.key, 1))}
                />
                <IconButton icon="trash-outline" color={theme.danger} label={`${strings.common.remove}: ${exName}`} onPress={() => update((tt, c) => W.templateRemoveExercise(tt, c, e.key))} />
              </View>
              <PlanRow e={e} unit={unit} onChange={(plan) => update((tt, c) => W.templateSetPlan(tt, c, e.key, plan))} />
            </Card>
          );
        })}

        <Button testID="template-add-exercise" icon="add" variant="secondary" label={strings.workout.addExercise} onPress={() => router.push(`/exercises?mode=template&templateId=${t.id}`)} />
        <Gap />
        <Button
          icon="play"
          label={s.start}
          disabled={!!active || t.exercises.length === 0}
          onPress={() => {
            actions.startWorkout(t.id);
            router.replace('/workout');
          }}
        />
        <Gap h={12} />
        <Button
          variant="secondary"
          icon="copy-outline"
          label={s.duplicate}
          onPress={() => {
            const c = actions.duplicateTemplate(t.id);
            if (c) {
              showToast(s.duplicated(c.name));
              router.replace(`/template/${c.id}`);
            }
          }}
        />
        <Gap h={12} />
        <Button variant="danger" icon="trash-outline" label={strings.common.delete} onPress={remove} />
      </Screen>
    </>
  );
}

/** FR-5: planned sets and optional target reps / weight. */
function PlanRow({
  e,
  unit,
  onChange,
}: {
  e: TemplateExercise;
  unit: WeightUnit;
  onChange: (p: Pick<TemplateExercise, 'plannedSets' | 'targetReps' | 'targetWeight'>) => void;
}) {
  const theme = useTheme();
  const [sets, setSets] = useState(e.plannedSets != null ? String(e.plannedSets) : '');
  const [reps, setReps] = useState(e.targetReps != null ? String(e.targetReps) : '');
  const [weight, setWeight] = useState(e.targetWeight != null ? String(roundForDisplay(kgToUnit(e.targetWeight, unit), 2)) : '');
  const plan = { plannedSets: e.plannedSets, targetReps: e.targetReps, targetWeight: e.targetWeight };
  const box = { minHeight: TOUCH, borderWidth: 1.5, borderRadius: 8, borderColor: theme.border, color: theme.text, backgroundColor: theme.bg, textAlign: 'center' as const, fontSize: 16 };
  const col = (label: string, input: React.ReactNode) => (
    <View style={{ flex: 1 }}>
      <Small>{label}</Small>
      {input}
    </View>
  );
  return (
    <View>
      <Small style={{ marginTop: 4, marginBottom: 4, fontWeight: '600' }}>{s.plan}</Small>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {col(
          s.plannedSets,
          <TextInput
            accessibilityLabel={s.plannedSets}
            value={sets}
            inputMode="numeric"
            keyboardType="number-pad"
            style={box}
            onChangeText={(v) => {
              setSets(v);
              const n = parseRepsInput(v);
              if (n === null || (!Number.isNaN(n) && n >= 1 && n <= 20)) onChange({ ...plan, plannedSets: n ?? undefined });
            }}
          />,
        )}
        {col(
          s.targetReps,
          <TextInput
            accessibilityLabel={s.targetReps}
            value={reps}
            inputMode="numeric"
            keyboardType="number-pad"
            style={box}
            onChangeText={(v) => {
              setReps(v);
              const n = parseRepsInput(v);
              if (n === null || !Number.isNaN(n)) onChange({ ...plan, targetReps: n ?? undefined });
            }}
          />,
        )}
        {col(
          s.targetWeight(unit),
          <TextInput
            accessibilityLabel={s.targetWeight(unit)}
            value={weight}
            inputMode="decimal"
            keyboardType="decimal-pad"
            style={box}
            onChangeText={(v) => {
              setWeight(v);
              const kg = parseWeightInput(v, unit);
              if (kg === null || !Number.isNaN(kg)) onChange({ ...plan, targetWeight: kg ?? undefined });
            }}
          />,
        )}
      </View>
    </View>
  );
}
