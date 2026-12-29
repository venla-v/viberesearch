import React from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Empty, Field, IconButton, Screen, T } from '@/components/ui';
import { Stepper } from '@/components/NumberInput';
import { useDataStore, useSettings } from '@/state/dataStore';
import { useWorkoutStore } from '@/state/workoutStore';
import * as TP from '@/core/templates';
import { findExercise } from '@/core/exerciseLibrary';
import { fromDisplay, toDisplay, weightStep } from '@/core/units';
import type { WorkoutTemplate } from '@/core/types';
import { fmt, s } from '@/i18n';
import { notify } from '@/lib/dialogs';
import { useTheme } from '@/theme';

export default function TemplateEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const t = useTheme();
  const tpl = useDataStore((st) => st.data.templates[id]);
  const custom = useDataStore((st) => st.data.exercises);
  const put = useDataStore((st) => st.put);
  const { unit } = useSettings();
  const active = useWorkoutStore((st) => st.active);
  const startFromTemplate = useWorkoutStore((st) => st.startFromTemplate);

  if (!tpl || tpl.deleted) {
    return (
      <Screen>
        <Empty text={s.history.notFound} />
      </Screen>
    );
  }

  const update = (fn: (x: WorkoutTemplate, now: number) => WorkoutTemplate) => put('templates', fn(tpl, Date.now()));

  return (
    <Screen>
      <Stack.Screen options={{ title: tpl.name || s.template.title }} />
      <Field
        label={s.template.name}
        placeholder={s.template.namePlaceholder}
        value={tpl.name}
        onChangeText={(v) => update((x, now) => TP.renameTemplate(x, v, now))}
        selectTextOnFocus
      />
      <T kind="heading">{s.template.exercises}</T>
      {tpl.exercises.length === 0 ? <Empty text={s.template.empty} /> : null}
      {tpl.exercises.map((row, i) => {
        const name = findExercise(custom, row.exerciseId)?.name ?? s.common.unknownExercise;
        return (
          <Card key={row.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <T kind="heading" style={{ flex: 1 }}>
                {name}
              </T>
              <IconButton icon="chevron-up" label={`${s.common.moveUp}: ${name}`} disabled={i === 0} onPress={() => update((x, now) => TP.moveTemplateExercise(x, row.id, -1, now))} />
              <IconButton
                icon="chevron-down"
                label={`${s.common.moveDown}: ${name}`}
                disabled={i === tpl.exercises.length - 1}
                onPress={() => update((x, now) => TP.moveTemplateExercise(x, row.id, 1, now))}
              />
              <IconButton icon="trash-outline" color={t.danger} label={`${s.common.remove}: ${name}`} onPress={() => update((x, now) => TP.removeTemplateExercise(x, row.id, now))} />
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <View style={{ flex: 1, minWidth: 130 }}>
                <T kind="small">{s.template.plannedSets}</T>
                <Stepper
                  integer
                  step={1}
                  value={row.plannedSets ?? 0}
                  label={`${name} ${s.template.plannedSets}`}
                  onChange={(v) => update((x, now) => TP.updateTemplateExercise(x, row.id, { plannedSets: v || undefined }, now))}
                />
              </View>
              <View style={{ flex: 1, minWidth: 130 }}>
                <T kind="small">{s.template.targetReps}</T>
                <Stepper
                  integer
                  step={1}
                  value={row.targetReps ?? 0}
                  label={`${name} ${s.template.targetReps}`}
                  onChange={(v) => update((x, now) => TP.updateTemplateExercise(x, row.id, { targetReps: v || undefined }, now))}
                />
              </View>
              <View style={{ flex: 1, minWidth: 130 }}>
                <T kind="small">{fmt(s.template.targetWeight, { unit })}</T>
                <Stepper
                  step={weightStep(unit)}
                  value={row.targetWeightKg ? toDisplay(row.targetWeightKg, unit) : 0}
                  label={`${name} ${fmt(s.template.targetWeight, { unit })}`}
                  onChange={(v) => update((x, now) => TP.updateTemplateExercise(x, row.id, { targetWeightKg: v ? fromDisplay(v, unit) : undefined }, now))}
                />
              </View>
            </View>
          </Card>
        );
      })}
      <Button
        title={s.template.addExercise}
        icon="add-circle-outline"
        variant="secondary"
        onPress={() => router.push({ pathname: '/pick-exercise', params: { target: 'template', id: tpl.id } })}
      />
      <Button
        title={s.template.startWorkout}
        icon="play"
        disabled={tpl.exercises.length === 0}
        onPress={() => {
          if (active) return notify(s.home.inProgress, s.home.activeExists);
          startFromTemplate(tpl);
          router.replace('/workout');
        }}
      />
    </Screen>
  );
}
