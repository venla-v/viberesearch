import React, { useState } from 'react';
import { TextInput, View } from 'react-native';
import { useStore } from '../store';
import { useNav } from '../nav';
import { useTheme } from '../theme';
import { uid } from '../logic/id';
import { toDisplay, fromDisplay } from '../logic/units';
import type { Template, TemplateItem } from '../logic/types';
import { Button, Card, confirm, Field, Row, Screen, Txt } from '../ui';
import { IconBtn } from '../WorkoutEditor';

export function TemplateList() {
  const { templates, exerciseName, upsert, remove } = useStore();
  const nav = useNav();
  return (
    <Screen title="Templates">
      <Button title="+ New template" onPress={() => nav.push('editTemplate', {})} />
      {!templates.length && <Txt muted>Templates are reusable lists of exercises. Create one, then start it from the Workout tab.</Txt>}
      {templates.map((tpl) => (
        <Card key={tpl.id}>
          <Txt h={2}>{tpl.name}</Txt>
          <Txt muted>{tpl.items.map((i) => `${exerciseName(i.exerciseId)}${i.sets ? ` ×${i.sets}` : ''}`).join(', ') || 'No exercises'}</Txt>
          <Row>
            <Button small kind="secondary" style={{ flex: 1 }} title="Edit" label={`Edit ${tpl.name}`} onPress={() => nav.push('editTemplate', { id: tpl.id })} />
            <Button small kind="secondary" style={{ flex: 1 }} title="Duplicate" label={`Duplicate ${tpl.name}`}
              onPress={() => upsert('templates', { ...tpl, id: uid(), name: `${tpl.name} (copy)` })} />
            <Button small kind="danger" style={{ flex: 1 }} title="Delete" label={`Delete ${tpl.name}`} onPress={async () => {
              if (await confirm('Delete template?', `"${tpl.name}" will be deleted. Past workouts are kept.`)) remove('templates', tpl.id);
            }} />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}

function SmallNum({ label, value, onChange }: { label: string; value?: number; onChange: (n?: number) => void }) {
  const t = useTheme();
  const [text, setText] = useState(value != null ? String(value) : '');
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Txt muted style={{ fontSize: 13 }}>{label}</Txt>
      <TextInput accessibilityLabel={label} value={text} inputMode="decimal" keyboardType="decimal-pad" placeholder="–" placeholderTextColor={t.muted}
        onChangeText={(s) => { setText(s); const n = parseFloat(s.replace(',', '.')); onChange(Number.isFinite(n) && n > 0 ? Math.min(n, 9999) : undefined); }}
        style={{ minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: t.border, backgroundColor: t.field, color: t.text, textAlign: 'center', fontSize: 17 }} />
    </View>
  );
}

export function EditTemplate({ id }: { id?: string }) {
  const { templates, exerciseName, upsert, unit } = useStore();
  const nav = useNav();
  const existing = templates.find((t) => t.id === id);
  const [tpl, setTpl] = useState<Template>(existing ?? { id: uid(), updatedAt: 0, name: '', items: [] });
  const setItems = (items: TemplateItem[]) => setTpl((t) => ({ ...t, items }));
  const patch = (i: number, p: Partial<TemplateItem>) => setTpl((t) => ({ ...t, items: t.items.map((it, j) => (j === i ? { ...it, ...p } : it)) }));
  const move = (i: number, d: number) => {
    const items = [...tpl.items];
    [items[i], items[i + d]] = [items[i + d], items[i]];
    setItems(items);
  };

  return (
    <Screen title={existing ? 'Edit template' : 'New template'}>
      <Field label="Template name" value={tpl.name} onChangeText={(name) => setTpl({ ...tpl, name })} placeholder="e.g. Leg day" maxLength={60} />
      {tpl.items.map((it, i) => {
        const name = exerciseName(it.exerciseId);
        return (
          <Card key={`${it.exerciseId}-${i}`}>
            <Row>
              <Txt h={2} style={{ flex: 1 }}>{name}</Txt>
              <IconBtn label={`Move ${name} up`} text="↑" disabled={i === 0} onPress={() => move(i, -1)} />
              <IconBtn label={`Move ${name} down`} text="↓" disabled={i === tpl.items.length - 1} onPress={() => move(i, 1)} />
              <IconBtn label={`Remove ${name}`} text="✕" danger onPress={() => setItems(tpl.items.filter((_, j) => j !== i))} />
            </Row>
            <Row>
              <SmallNum label="Sets" value={it.sets} onChange={(n) => patch(i, { sets: n && Math.round(n) })} />
              <SmallNum label="Target reps" value={it.reps} onChange={(n) => patch(i, { reps: n && Math.round(n) })} />
              <SmallNum label={`Target ${unit}`} value={it.weight != null ? toDisplay(it.weight, unit) : undefined}
                onChange={(n) => patch(i, { weight: n != null ? fromDisplay(n, unit) : undefined })} />
            </Row>
          </Card>
        );
      })}
      <Button kind="secondary" title="+ Add exercise" onPress={() => nav.push('pickExercise', {
        onPick: (exerciseId: string) => setTpl((t) => ({ ...t, items: [...t.items, { exerciseId, sets: 3 }] })),
      })} />
      <Button title="Save template" disabled={!tpl.name.trim()} onPress={() => { upsert('templates', { ...tpl, name: tpl.name.trim() }); nav.pop(); }} />
    </Screen>
  );
}
