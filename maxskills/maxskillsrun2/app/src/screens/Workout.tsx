import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../store';
import { useNav } from '../nav';
import { t } from '../i18n';
import { useTheme } from '../theme';
import { Body, Btn, Card, confirm, Field, H2, Muted, notify, Row, Screen } from '../ui';
import { moveItem, startWorkout, uid } from '../core/workout';
import { Template } from '../core/types';
import { ExercisePicker, exName } from './Exercises';
import { useNow } from './ActiveWorkout';

export function WorkoutHome() {
  const { data, update, upsert, remove } = useStore();
  const nav = useNav();
  const c = useTheme();
  const now = useNow();
  const templates = data.templates.filter(x => !x.deleted).sort((a, b) => a.name.localeCompare(b.name));

  const start = (tpl?: Template) => {
    if (data.active) return notify(t.home.alreadyActive);
    update(d => ({ ...d, active: startWorkout(d.sessions, tpl) }));
    nav.push({ name: 'active' });
  };

  return (
    <Screen title={t.appName}>
      {data.active ? (
        <Card style={{ borderColor: c.primary, borderWidth: 2 }}>
          <H2>{t.home.resumeTitle}</H2>
          <Muted>{t.workout.elapsed(Math.floor((now - data.active.startedAt) / 60000))} · {t.home.exercisesCount(data.active.exercises.length)}</Muted>
          <Btn kind="primary" label={t.home.resume} onPress={() => nav.push({ name: 'active' })} />
        </Card>
      ) : (
        <Btn kind="primary" label={t.home.startEmpty} onPress={() => start()} />
      )}
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>{t.home.templates}</H2>
        <Btn small label={`+ ${t.home.newTemplate}`} onPress={() => nav.push({ name: 'template' })} />
      </Row>
      {!templates.length && <Muted>{t.home.noTemplates}</Muted>}
      {templates.map(tpl => (
        <Card key={tpl.id}>
          <Body style={{ fontWeight: '700', fontSize: 18 }}>{tpl.name}</Body>
          <Muted>{tpl.exercises.map(e => exName(data, e.exerciseId)).join(', ') || t.template.empty}</Muted>
          <Row>
            <Btn kind="primary" label={t.home.start} a11y={`${t.home.start} ${tpl.name}`} onPress={() => start(tpl)} />
            <Btn small label={t.common.edit} a11y={`${t.common.edit} ${tpl.name}`} onPress={() => nav.push({ name: 'template', id: tpl.id })} />
            <Btn small label={t.home.duplicate} a11y={`${t.home.duplicate} ${tpl.name}`}
              onPress={() => upsert('templates', { ...tpl, id: uid(), name: t.home.copyOf(tpl.name) })} />
            <Btn small kind="plain" label={t.common.delete} a11y={`${t.common.delete} ${tpl.name}`}
              onPress={() => confirm(t.home.deleteTemplate, t.home.deleteTemplateMsg(tpl.name), t.common.delete, () => remove('templates', tpl.id))} />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}

export function TemplateEditor({ id }: { id?: string }) {
  const { data, upsert } = useStore();
  const nav = useNav();
  const c = useTheme();
  const existing = data.templates.find(x => x.id === id && !x.deleted);
  const [tpl, setTpl] = useState<Template>(existing ?? { id: uid(), updatedAt: 0, name: '', exercises: [] });
  const [picking, setPicking] = useState(false);

  const save = () => {
    if (!tpl.name.trim()) return notify(t.template.nameRequired);
    upsert('templates', { ...tpl, name: tpl.name.trim() });
    nav.pop();
  };
  const setSets = (i: number, n: number) =>
    setTpl({ ...tpl, exercises: tpl.exercises.map((e, j) => (j === i ? { ...e, plannedSets: Math.max(1, Math.min(20, n)) } : e)) });

  return (
    <Screen title={t.template.title} onBack={nav.pop} right={<Btn small kind="primary" label={t.common.save} onPress={save} />}>
      <Field label={t.template.name} placeholder={t.template.namePlaceholder} value={tpl.name} onChangeText={name => setTpl({ ...tpl, name })} />
      {!tpl.exercises.length && <Muted>{t.template.empty}</Muted>}
      {tpl.exercises.map((e, i) => {
        const name = exName(data, e.exerciseId);
        return (
          <Card key={i}>
            <Body style={{ fontWeight: '700' }}>{i + 1}. {name}</Body>
            {/* FR-5: planned sets per exercise */}
            <Row>
              <Btn small label="−" a11y={`${t.template.fewerSets}, ${name}`} onPress={() => setSets(i, e.plannedSets - 1)} />
              <Text style={{ color: c.text, fontSize: 17, minWidth: 60, textAlign: 'center' }}>{e.plannedSets} {t.template.sets}</Text>
              <Btn small label="+" a11y={`${t.template.moreSets}, ${name}`} onPress={() => setSets(i, e.plannedSets + 1)} />
              <View style={{ flex: 1 }} />
              <Btn small label="↑" a11y={`${t.common.moveUp} ${name}`} disabled={i === 0} onPress={() => setTpl({ ...tpl, exercises: moveItem(tpl.exercises, i, -1) })} />
              <Btn small label="↓" a11y={`${t.common.moveDown} ${name}`} disabled={i === tpl.exercises.length - 1} onPress={() => setTpl({ ...tpl, exercises: moveItem(tpl.exercises, i, 1) })} />
              <Btn small kind="plain" label="✕" a11y={`${t.common.remove} ${name}`} onPress={() => setTpl({ ...tpl, exercises: tpl.exercises.filter((_, j) => j !== i) })} />
            </Row>
          </Card>
        );
      })}
      <Btn label={`+ ${t.template.addExercise}`} onPress={() => setPicking(true)} />
      <ExercisePicker visible={picking} onClose={() => setPicking(false)}
        onPick={exerciseId => { setTpl({ ...tpl, exercises: [...tpl.exercises, { exerciseId, plannedSets: 3 }] }); setPicking(false); }} />
    </Screen>
  );
}

export const PressableCard = ({ onPress, a11y, children }: { onPress: () => void; a11y: string; children: React.ReactNode }) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
    <Card>{children}</Card>
  </Pressable>
);
