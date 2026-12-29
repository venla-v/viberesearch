// Template editor (FR-3..FR-6): rename, add/remove/reorder exercises, planned
// sets and optional targets (FR-5). Changes save automatically.

import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useDialog } from '../../components/Dialog';
import { Button, Card, EmptyState, Field, IconButton, Row, Screen, T } from '../../components/ui';
import { findExercise } from '../../core/exerciseLibrary';
import {
  moveTemplateExercise,
  removeTemplateExercise,
  renameTemplate,
  updateTemplateExercise,
} from '../../core/templates';
import type { TemplateExercise, WeightUnit } from '../../core/types';
import { kgToUnit, parseNumberInput, roundTo, unitToKg } from '../../core/units';
import { t } from '../../i18n';
import { deleteTemplate, startWorkout, updateTemplate } from '../../store/actions';
import { useAppState } from '../../store/store';
import { spacing, useTheme } from '../../theme/theme';

export default function TemplateEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tpl = useAppState((d) => d.templates[id]);
  const custom = useAppState((d) => d.exercises);
  const unit = useAppState((d) => d.settings.unit);
  const active = useAppState((d) => d.active);
  const [name, setName] = useState(tpl?.name ?? '');
  const dialog = useDialog();
  const c = useTheme();

  useEffect(() => {
    if (tpl && tpl.name !== name && name.trim()) {
      const h = setTimeout(() => updateTemplate(id, (x, at) => renameTemplate(x, name.trim(), at)), 400);
      return () => clearTimeout(h);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  if (!tpl) {
    return (
      <Screen>
        <EmptyState text={t('templates.notFound')} />
      </Screen>
    );
  }

  async function remove() {
    const ok = await dialog.confirm({
      title: t('templates.deleteTitle', { name: tpl!.name }),
      message: t('templates.deleteMessage'),
      confirmLabel: t('common.delete'),
      destructive: true,
    });
    if (ok) {
      deleteTemplate(id);
      router.back();
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: tpl.name || t('templates.editTitle') }} />
      <Screen
        footer={
          <Button
            label={t('templates.start')}
            icon="play"
            variant="success"
            disabled={tpl.exercises.length === 0 || !!active}
            onPress={() => {
              startWorkout(id);
              router.replace('/workout');
            }}
          />
        }
      >
        <Field label={t('templates.newName')} value={name} onChangeText={setName} testID="template-name" />
        {tpl.exercises.length === 0 ? <EmptyState text={t('templates.noExercises')} /> : null}
        {tpl.exercises.map((te, i) => (
          <TemplateExerciseCard
            key={te.id}
            te={te}
            name={findExercise(custom, te.exerciseId)?.name ?? t('common.unknownExercise')}
            first={i === 0}
            last={i === tpl.exercises.length - 1}
            unit={unit}
            onMove={(delta) => updateTemplate(id, (x, at) => moveTemplateExercise(x, te.id, delta, at))}
            onRemove={() => updateTemplate(id, (x, at) => removeTemplateExercise(x, te.id, at))}
            onPatch={(patch) => updateTemplate(id, (x, at) => updateTemplateExercise(x, te.id, patch, at))}
            dangerColor={c.danger}
          />
        ))}
        <Button
          label={t('workout.addExercise')}
          icon="plus"
          variant="secondary"
          onPress={() => router.push({ pathname: '/exercises', params: { target: `template:${id}` } })}
          testID="template-add-exercise"
        />
        <Button label={t('common.delete')} icon="trash" variant="ghost" onPress={remove} />
      </Screen>
    </>
  );
}

function NumberField({
  label,
  value,
  onCommit,
  decimal,
}: {
  label: string;
  value: number | null | undefined;
  onCommit: (v: number | null) => void;
  decimal?: boolean;
}) {
  const [text, setText] = useState(value === null || value === undefined ? '' : String(value));
  return (
    <View style={styles.numberField}>
      <Field
        label={label}
        value={text}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
        inputMode={decimal ? 'decimal' : 'numeric'}
        onChangeText={(s) => {
          setText(s);
          const v = parseNumberInput(s);
          if (s.trim() === '') onCommit(null);
          else if (v !== null) onCommit(v);
        }}
        placeholder="–"
      />
    </View>
  );
}

function TemplateExerciseCard({
  te,
  name,
  first,
  last,
  unit,
  onMove,
  onRemove,
  onPatch,
  dangerColor,
}: {
  te: TemplateExercise;
  name: string;
  first: boolean;
  last: boolean;
  unit: WeightUnit;
  onMove: (delta: number) => void;
  onRemove: () => void;
  onPatch: (p: Partial<Pick<TemplateExercise, 'plannedSets' | 'targetReps' | 'targetWeight'>>) => void;
  dangerColor: string;
}) {
  return (
    <Card style={styles.card}>
      <Row>
        <T variant="heading" style={styles.flex}>
          {name}
        </T>
        <IconButton icon="up" label={`${t('common.moveUp')}: ${name}`} disabled={first} onPress={() => onMove(-1)} />
        <IconButton icon="down" label={`${t('common.moveDown')}: ${name}`} disabled={last} onPress={() => onMove(1)} />
        <IconButton icon="trash" label={`${t('common.remove')}: ${name}`} onPress={onRemove} color={dangerColor} />
      </Row>
      <Row style={styles.fields}>
        <NumberField
          label={t('templates.plannedSets')}
          value={te.plannedSets}
          onCommit={(v) => v !== null && v > 0 && onPatch({ plannedSets: v })}
        />
        <NumberField
          label={t('templates.targetReps')}
          value={te.targetReps}
          onCommit={(v) => onPatch({ targetReps: v === null ? null : Math.round(v) })}
        />
        <NumberField
          label={t('templates.targetWeight', { unit })}
          decimal
          value={
            te.targetWeight === null || te.targetWeight === undefined
              ? null
              : roundTo(kgToUnit(te.targetWeight, unit), 2)
          }
          onCommit={(v) => onPatch({ targetWeight: v === null ? null : unitToKg(v, unit) })}
        />
      </Row>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { padding: spacing.md },
  fields: { alignItems: 'flex-start', flexWrap: 'wrap' },
  numberField: { flex: 1, minWidth: 90 },
});
