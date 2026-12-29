import { HomeFallback } from '../../components/HomeFallback';
import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { useDialogs } from '../../components/Dialogs';
import { ExercisePicker } from '../../components/ExercisePicker';
import { Banner, Button, Card, Field, IconButton, Row, Screen, Txt } from '../../components/ui';
import type { WorkoutTemplate } from '../../core/types';
import { kgToUnit, parseNumber, unitToKg } from '../../core/units';
import {
  addTemplateExercise,
  createTemplate,
  moveTemplateExercise,
  removeTemplateExercise,
  updateTemplateExercise,
} from '../../core/workout';
import { t } from '../../i18n';
import { exerciseName, useExercises, useSettings, useStore } from '../../state/store';
import { MIN_TOUCH, useTheme } from '../../theme';

/** FR-3, FR-4, FR-5, FR-6: create or edit a template. Changes save as you go. */
export default function TemplateEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const th = useTheme();
  const { byId } = useExercises();
  const { unit } = useSettings();
  const stored = useStore((s) => (id && id !== 'new' ? s.collections.templates[id] : undefined));
  const put = useStore((s) => s.put);
  const active = useStore((s) => s.active);
  const startWorkout = useStore((s) => s.startWorkout);
  const { confirm } = useDialogs();
  const [draft, setDraft] = useState<WorkoutTemplate>(() => stored ?? createTemplate('', Date.now()));
  const [picking, setPicking] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const isNew = !stored;

  // Pick up changes made elsewhere (e.g. synced from another device).
  const [seenUpdate, setSeenUpdate] = useState(stored?.updatedAt);
  if (stored && stored.updatedAt !== seenUpdate) {
    setSeenUpdate(stored.updatedAt);
    if (stored.updatedAt > draft.updatedAt) setDraft(stored);
  }

  const change = (fn: (tpl: WorkoutTemplate, now: number) => WorkoutTemplate) => {
    const next = fn(draft, Date.now());
    setDraft(next);
    if (next.name.trim()) put('templates', next);
  };

  const done = () => {
    if (!draft.name.trim()) {
      setNameError(t('template.nameRequired'));
      return;
    }
    put('templates', { ...draft, name: draft.name.trim(), updatedAt: Date.now() });
    router.back();
  };

  const start = async () => {
    if (!draft.name.trim()) return setNameError(t('template.nameRequired'));
    put('templates', draft);
    if (active) {
      if (await confirm({ title: t('home.activeExists'), message: t('home.activeExistsMsg'), confirmLabel: t('home.goToWorkout') })) router.push('/workout');
      return;
    }
    startWorkout(draft);
    router.replace('/workout');
  };

  if (id && id !== 'new' && !stored && draft.name === '') {
    return (
      <Screen>
      <HomeFallback to={'/'} />
        <Banner>{t('history.notFound')}</Banner>
      </Screen>
    );
  }

  const numInput = (label: string, value: number | null | undefined, onValue: (v: number | null) => void, decimal = false) => (
    <View style={{ flex: 1 }}>
      <Txt variant="label">{label}</Txt>
      <TextInput
        accessibilityLabel={label}
        defaultValue={value == null ? '' : String(value)}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
        inputMode={decimal ? 'decimal' : 'numeric'}
        placeholder="–"
        placeholderTextColor={th.textMuted}
        onChangeText={(v) => onValue(parseNumber(v))}
        style={{ borderWidth: 1, borderColor: th.border, borderRadius: 8, minHeight: MIN_TOUCH, color: th.text, fontSize: 17, textAlign: 'center', backgroundColor: th.card }}
      />
    </View>
  );

  return (
    <Screen>
      <HomeFallback to={'/'} />
      <Stack.Screen options={{ title: isNew ? t('home.newTemplate') : draft.name || t('template.title') }} />
      <Field
        label={t('template.name')}
        placeholder={t('template.namePlaceholder')}
        value={draft.name}
        error={nameError}
        maxLength={60}
        autoFocus={isNew}
        onChangeText={(v) => {
          setNameError(null);
          change((d, now) => ({ ...d, name: v, updatedAt: now }));
        }}
      />

      {draft.exercises.length === 0 ? <Txt variant="muted" style={{ marginBottom: 12 }}>{t('template.empty')}</Txt> : null}

      {draft.exercises.map((e, i) => {
        const name = exerciseName(byId, e.exerciseId);
        return (
          <Card key={e.key}>
            <Row>
              <Txt variant="h3" style={{ flex: 1 }}>
                {i + 1}. {name}
              </Txt>
              <IconButton label={`${t('common.moveUp')}: ${name}`} disabled={i === 0} onPress={() => change((d, now) => moveTemplateExercise(d, e.key, -1, now))}>
                <Ionicons name="arrow-up" size={22} color={th.text} />
              </IconButton>
              <IconButton label={`${t('common.moveDown')}: ${name}`} disabled={i === draft.exercises.length - 1} onPress={() => change((d, now) => moveTemplateExercise(d, e.key, 1, now))}>
                <Ionicons name="arrow-down" size={22} color={th.text} />
              </IconButton>
              <IconButton label={`${t('common.remove')}: ${name}`} onPress={() => change((d, now) => removeTemplateExercise(d, e.key, now))}>
                <Ionicons name="trash-outline" size={22} color={th.danger} />
              </IconButton>
            </Row>
            <Row style={{ marginTop: 6 }}>
              {numInput(`${t('template.plannedSets')}`, e.plannedSets, (v) => change((d, now) => updateTemplateExercise(d, e.key, { plannedSets: v == null ? null : Math.min(20, Math.round(v)) }, now)))}
              {numInput(t('template.targetReps'), e.targetReps, (v) => change((d, now) => updateTemplateExercise(d, e.key, { targetReps: v == null ? null : Math.round(v) }, now)))}
              {numInput(
                t('template.targetWeight', { unit }),
                e.targetWeightKg == null ? null : Math.round(kgToUnit(e.targetWeightKg, unit) * 100) / 100,
                (v) => change((d, now) => updateTemplateExercise(d, e.key, { targetWeightKg: v == null ? null : unitToKg(v, unit) }, now)),
                true,
              )}
            </Row>
          </Card>
        );
      })}

      <Button title={t('template.addExercise')} variant="secondary" large onPress={() => setPicking(true)} icon={<Ionicons name="add" size={22} color={th.text} />} style={{ marginBottom: 16 }} />
      <Row>
        <Button title={t('common.done')} onPress={done} style={{ flex: 1 }} />
        <Button title={t('template.startWorkout')} variant="success" onPress={start} disabled={draft.exercises.length === 0} style={{ flex: 1 }} />
      </Row>

      <ExercisePicker visible={picking} onClose={() => setPicking(false)} onPick={(exId) => change((d, now) => addTemplateExercise(d, exId, now))} />
    </Screen>
  );
}
