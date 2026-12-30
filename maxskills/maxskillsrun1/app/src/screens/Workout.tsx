import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { getState, live, remove, setActive, upsert, useStore } from '../store';
import { Button, Card, confirm, Field, H2, notify, NumberInput, Row, Screen, Txt } from '../ui';
import { ExercisePicker, useExerciseName } from '../ExercisePicker';
import { WorkoutEditor } from '../WorkoutEditor';
import { t } from '../i18n';
import { finishSession, sessionToTemplate, startSession } from '../logic/workout';
import { formatWeight, unitToKg } from '../logic/units';
import { uid } from '../logic/id';
import { useTheme } from '../theme';
import { syncNow } from '../api';
import type { Template } from '../types';

const elapsed = (from: number, to = Date.now()) => {
  const m = Math.floor((to - from) / 60000);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
};

function useTick() {
  const [, set] = useState(0);
  useEffect(() => {
    const i = setInterval(() => set((n) => n + 1), 15000);
    return () => clearInterval(i);
  }, []);
}

export function HomeScreen() {
  const nav = useNavigation<any>();
  const active = useStore((s) => s.active);
  const templates = live(useStore((s) => s.data.templates)).sort((a, b) => a.name.localeCompare(b.name));
  useTick();

  const start = (tpl: Template | null) => {
    if (getState().active) return notify(t.home.activeExists, t.home.activeExistsMsg);
    setActive(startSession(tpl, live(getState().data.sessions), Date.now()));
    nav.navigate('Active');
  };

  return (
    <Screen>
      {active ? (
        <Card>
          <Txt muted>{t.home.inProgress} · {elapsed(active.startedAt)}</Txt>
          <H2>{active.name}</H2>
          <Button variant="primary" label={t.home.resume} onPress={() => nav.navigate('Active')} />
        </Card>
      ) : (
        <Button variant="primary" label={t.home.startEmpty} onPress={() => start(null)} style={{ marginBottom: 20, minHeight: 56 }} />
      )}
      <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <H2>{t.home.templates}</H2>
        <Button small label={`+ ${t.home.newTemplate}`} onPress={() => nav.navigate('Template', {})} />
      </Row>
      {!templates.length && <Txt muted>{t.home.noTemplates}</Txt>}
      {templates.map((tpl) => (
        <Card key={tpl.id}>
          <Txt style={{ fontSize: 18, fontWeight: '700' }}>{tpl.name}</Txt>
          <Txt muted style={{ marginBottom: 10 }}>{t.home.exercisesCount(tpl.items.length)}</Txt>
          <Row wrap>
            <Button variant="primary" small label={t.home.start} a11y={`${t.home.start}: ${tpl.name}`} onPress={() => start(tpl)} />
            <Button small label={t.common.edit} a11y={`${t.common.edit}: ${tpl.name}`} onPress={() => nav.navigate('Template', { id: tpl.id })} />
            <Button small label={t.home.duplicate} a11y={`${t.home.duplicate}: ${tpl.name}`} onPress={() => upsert('templates', { ...tpl, id: uid(), name: t.home.copyOf(tpl.name) })} />
            <Button small variant="danger" label={t.common.delete} a11y={`${t.common.delete}: ${tpl.name}`}
              onPress={() => confirm(t.home.deleteTemplate, t.home.deleteTemplateMsg, t.common.delete, () => remove('templates', tpl.id))} />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}

/** FR-3, FR-4, FR-5, FR-6 */
export function TemplateScreen({ route }: { route: { params: { id?: string } } }) {
  const nav = useNavigation<any>();
  const existing = useStore((s) => s.data.templates.find((x) => x.id === route.params?.id));
  const unit = useStore((s) => s.data.settings.unit);
  const name = useExerciseName();
  const [tpl, setTpl] = useState<Template>(existing ?? { id: uid(), updatedAt: 0, name: '', items: [] });
  const [picking, setPicking] = useState(false);

  const items = tpl.items;
  const setItems = (next: Template['items']) => setTpl({ ...tpl, items: next });
  const move = (i: number, d: number) => {
    const n = [...items];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    setItems(n);
  };
  const save = () => {
    if (!tpl.name.trim()) return notify(t.template.needName);
    upsert('templates', { ...tpl, name: tpl.name.trim() });
    nav.goBack();
  };

  return (
    <Screen>
      <Field label={t.template.name} value={tpl.name} onChangeText={(n) => setTpl({ ...tpl, name: n })} placeholder={t.template.namePlaceholder} />
      {!items.length && <Txt muted style={{ marginBottom: 12 }}>{t.template.empty}</Txt>}
      {items.map((it, i) => (
        <Card key={`${it.exerciseId}-${i}`}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt style={{ flex: 1, fontSize: 17, fontWeight: '700' }}>{name(it.exerciseId)}</Txt>
            <Button small variant="ghost" label="↑" a11y={`${t.common.moveUp}: ${name(it.exerciseId)}`} disabled={i === 0} onPress={() => move(i, -1)} />
            <Button small variant="ghost" label="↓" a11y={`${t.common.moveDown}: ${name(it.exerciseId)}`} disabled={i === items.length - 1} onPress={() => move(i, 1)} />
            <Button small variant="ghost" label="✕" a11y={`${t.common.remove}: ${name(it.exerciseId)}`} onPress={() => setItems(items.filter((_, j) => j !== i))} />
          </Row>
          <Row wrap style={{ marginTop: 6 }}>
            <View>
              <Txt muted style={{ fontSize: 13 }}>{t.template.sets}</Txt>
              <NumberInput label={`${t.template.sets}: ${name(it.exerciseId)}`} width={64} value={it.sets}
                onChange={(v) => setItems(items.map((x, j) => (j === i ? { ...x, sets: Math.max(1, Math.min(20, Math.round(v) || 1)) } : x)))} />
            </View>
            <View>
              <Txt muted style={{ fontSize: 13 }}>{t.template.targetReps}</Txt>
              <NumberInput label={`${t.template.targetReps}: ${name(it.exerciseId)}`} width={64} value={it.reps ?? 0}
                onChange={(v) => setItems(items.map((x, j) => (j === i ? { ...x, reps: Math.round(v) || undefined } : x)))} />
            </View>
            <View>
              <Txt muted style={{ fontSize: 13 }}>{t.template.targetWeight(unit)}</Txt>
              <NumberInput label={`${t.template.targetWeight(unit)}: ${name(it.exerciseId)}`} value={it.weight ? Number(formatWeight(it.weight, unit)) : 0}
                onChange={(v) => setItems(items.map((x, j) => (j === i ? { ...x, weight: v ? unitToKg(v, unit) : undefined } : x)))} />
            </View>
          </Row>
        </Card>
      ))}
      <Button label={`+ ${t.template.addExercise}`} onPress={() => setPicking(true)} style={{ marginBottom: 12 }} />
      <Button variant="primary" label={t.common.save} onPress={save} />
      <ExercisePicker visible={picking} onClose={() => setPicking(false)}
        onPick={(id) => { setPicking(false); setItems([...items, { exerciseId: id, sets: 3 }]); }} />
    </Screen>
  );
}

/** FR-15: optional countdown between sets. Lives in memory only; it's a convenience, not workout data. */
function RestTimer() {
  const theme = useTheme();
  const [end, setEnd] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!end) return;
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, [end]);
  const left = end ? Math.max(0, Math.ceil((end - now) / 1000)) : 0;
  return (
    <Card>
      <Row wrap>
        <Txt style={{ fontWeight: '700' }}>{t.workout.rest}</Txt>
        {[60, 90, 120, 180].map((sec) => (
          <Button key={sec} small label={sec % 60 === 0 ? `${sec / 60} min` : `${sec} s`} onPress={() => { setNow(Date.now()); setEnd(Date.now() + sec * 1000); }} />
        ))}
        {end ? <Button small variant="ghost" label={t.workout.stop} onPress={() => setEnd(null)} /> : null}
      </Row>
      {end ? (
        <Text accessibilityLiveRegion="polite" style={{ fontSize: 22, fontWeight: '700', marginTop: 6, color: theme.text }}>
          {left ? t.workout.restLeft(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`) : t.workout.restDone}
        </Text>
      ) : null}
    </Card>
  );
}

/** The active workout. Every edit is written to storage immediately (FR-13, NFR-13). */
export function ActiveWorkoutScreen() {
  const nav = useNavigation<any>();
  const active = useStore((s) => s.active);
  useTick();
  if (!active) {
    return <Screen><Txt muted>{t.history.empty}</Txt></Screen>;
  }

  const finish = () => {
    if (!active.exercises.length) return notify(t.workout.finishEmpty, t.workout.finishEmptyMsg);
    upsert('sessions', finishSession(active, Date.now()));
    setActive(null);
    syncNow().catch(() => undefined); // offline is fine: it syncs later
    nav.popTo('Tabs', { screen: 'HistoryTab' });
  };
  const discard = () => confirm(t.workout.discardQ, t.workout.discardMsg, t.workout.discard, () => { setActive(null); nav.goBack(); });
  const saveTpl = () => {
    upsert('templates', sessionToTemplate(active, active.name, Date.now()));
    notify(t.workout.templateSaved);
  };

  return (
    <Screen>
      <Field label={t.workout.name} value={active.name} onChangeText={(name) => setActive({ ...active, name })} />
      <Txt muted style={{ marginBottom: 12 }}>
        {t.workout.started} {new Date(active.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {t.workout.elapsed} {elapsed(active.startedAt)}
      </Txt>
      <RestTimer />
      <WorkoutEditor session={active} onChange={(s) => setActive(s)} />
      <Field label={t.workout.note} value={active.note ?? ''} onChangeText={(note) => setActive({ ...active, note })} placeholder={t.workout.notePlaceholder} multiline />
      <Button variant="primary" label={t.workout.finish} onPress={finish} style={{ marginBottom: 10, minHeight: 56 }} />
      <Row>
        {!active.templateId && <Button label={t.workout.saveAsTemplate} onPress={saveTpl} style={{ flex: 1 }} />}
        <Button variant="danger" label={t.workout.discard} onPress={discard} style={{ flex: 1 }} />
      </Row>
    </Screen>
  );
}

