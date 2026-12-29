import { HomeFallback } from '../../components/HomeFallback';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { TextInput } from 'react-native';
import { useDialogs } from '../../components/Dialogs';
import { WorkoutEditor } from '../../components/WorkoutEditor';
import { Banner, Button, Card, Field, Row, Screen, Txt } from '../../components/ui';
import { dateKeyToTime, isValidDateKey, toDateKey } from '../../core/stats';
import { formatDuration, templateFromWorkout, workoutDuration } from '../../core/workout';
import { formatDateTime, t } from '../../i18n';
import { useStore, useWorkouts } from '../../state/store';
import { MIN_TOUCH, useTheme } from '../../theme';

/** FR-21: view, edit or delete a finished workout. Edits save immediately. */
export default function WorkoutDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const th = useTheme();
  const w = useStore((s) => s.collections.workouts[id ?? '']);
  const updateWorkout = useStore((s) => s.updateWorkout);
  const remove = useStore((s) => s.remove);
  const put = useStore((s) => s.put);
  const history = useWorkouts();
  const { confirm, prompt, toast } = useDialogs();
  const [dateText, setDateText] = useState(w ? toDateKey(w.startedAt) : '');
  const [durText, setDurText] = useState(() => (w ? String(Math.round(workoutDuration(w, Date.now()) / 60000)) : ''));

  if (!w || w.deletedAt || w.endedAt == null) {
    return (
      <Screen>
      <HomeFallback to={'/history'} />
        <Banner>{t('history.notFound')}</Banner>
        <Button title={t('common.back')} onPress={() => router.replace('/history')} />
      </Screen>
    );
  }

  const del = async () => {
    if (await confirm({ title: t('history.deleteTitle'), message: t('history.deleteMsg'), confirmLabel: t('common.delete'), destructive: true })) {
      remove('workouts', w.id);
      toast(t('history.deleted'));
      router.replace('/history');
    }
  };

  const applyDate = (v: string) => {
    setDateText(v);
    if (!isValidDateKey(v)) return;
    const old = new Date(w.startedAt);
    const d = new Date(dateKeyToTime(v));
    d.setHours(old.getHours(), old.getMinutes(), old.getSeconds(), 0);
    const delta = d.getTime() - w.startedAt;
    updateWorkout(w.id, (x, now) => ({ ...x, startedAt: x.startedAt + delta, endedAt: (x.endedAt ?? x.startedAt) + delta, updatedAt: now }));
  };

  const applyDuration = (v: string) => {
    setDurText(v);
    const min = Number(v);
    if (!Number.isFinite(min) || min < 0 || min > 24 * 60) return;
    updateWorkout(w.id, (x, now) => ({ ...x, endedAt: x.startedAt + Math.round(min) * 60000, updatedAt: now }));
  };

  const saveTemplate = async () => {
    const name = await prompt({ title: t('workout.saveAsTemplate'), input: { label: t('template.name'), initial: w.name }, confirmLabel: t('common.save') });
    if (!name) return;
    const tpl = templateFromWorkout(w, name, Date.now());
    put('templates', tpl);
    toast(t('workout.templateSaved', { name: tpl.name }));
  };

  return (
    <Screen>
      <HomeFallback to={'/history'} />
      <Stack.Screen options={{ title: w.name }} />
      <Card>
        <Txt variant="label">{t('workout.name')}</Txt>
        <TextInput
          accessibilityLabel={t('workout.name')}
          value={w.name}
          onChangeText={(v) => updateWorkout(w.id, (x, now) => ({ ...x, name: v, updatedAt: now }))}
          maxLength={60}
          style={{ color: th.text, fontSize: 20, fontWeight: '700', minHeight: MIN_TOUCH, borderBottomWidth: 1, borderColor: th.border, marginBottom: 8 }}
        />
        <Txt variant="muted">
          {formatDateTime(w.startedAt)} · {t('history.duration')}: {formatDuration(workoutDuration(w, w.endedAt ?? w.startedAt))}
        </Txt>
        <Row style={{ marginTop: 10 }}>
          <Field label={t('stats.date')} value={dateText} onChangeText={applyDate} error={isValidDateKey(dateText) ? null : t('stats.invalidDate')} style={{ flex: 1 }} />
          <Field label={`${t('history.duration')} (min)`} value={durText} onChangeText={applyDuration} keyboardType="number-pad" inputMode="numeric" style={{ flex: 1 }} />
        </Row>
      </Card>

      <WorkoutEditor workout={w} update={(fn) => updateWorkout(w.id, fn)} history={history} mode="history" />

      <TextInput
        accessibilityLabel={t('workout.note')}
        placeholder={`${t('workout.note')}: ${t('workout.notePlaceholder')}`}
        placeholderTextColor={th.textMuted}
        value={w.note ?? ''}
        onChangeText={(v) => updateWorkout(w.id, (x, now) => ({ ...x, note: v, updatedAt: now }))}
        multiline
        maxLength={1000}
        style={{ borderWidth: 1, borderColor: th.border, borderRadius: 10, minHeight: MIN_TOUCH, padding: 10, color: th.text, backgroundColor: th.card, marginVertical: 16, fontSize: 15 }}
      />
      <Row>
        <Button title={t('workout.saveAsTemplate')} variant="secondary" onPress={saveTemplate} style={{ flex: 1 }} />
        <Button title={t('common.delete')} variant="danger" onPress={del} style={{ flex: 1 }} />
      </Row>
    </Screen>
  );
}
