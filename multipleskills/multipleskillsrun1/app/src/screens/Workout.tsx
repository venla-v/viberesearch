import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useStore } from '../store';
import { useNav } from '../nav';
import { useTheme } from '../theme';
import { unfinishedSets, workoutToTemplate } from '../logic/workout';
import { uid } from '../logic/id';
import { MUSCLES } from '../library';
import { Button, Card, confirm, Field, fmtDuration, notify, Row, Screen, Txt } from '../ui';
import { WorkoutEditor } from '../WorkoutEditor';

export function WorkoutHome() {
  const { active, templates, startWorkout, exerciseName } = useStore();
  const nav = useNav();
  const begin = (tpl?: Parameters<typeof startWorkout>[0]) => { startWorkout(tpl); nav.push('active'); };
  return (
    <Screen title="Workout">
      {active ? (
        <Card>
          <Txt h={2}>Workout in progress</Txt>
          <Txt muted>Started {new Date(active.startedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} · {active.exercises.length} exercises</Txt>
          <Button title="Resume workout" onPress={() => nav.push('active')} />
        </Card>
      ) : (
        <Button title="Start empty workout" onPress={() => begin()} />
      )}
      <Txt h={2} style={{ marginTop: 8 }}>Start from a template</Txt>
      {!templates.length && (
        <Card>
          <Txt muted>No templates yet. A template is a saved list of exercises you can start with one tap.</Txt>
          <Button kind="secondary" title="Create a template" onPress={() => nav.push('editTemplate', {})} />
        </Card>
      )}
      {templates.map((tpl) => (
        <Card key={tpl.id}>
          <Txt h={2}>{tpl.name}</Txt>
          <Txt muted>{tpl.items.map((i) => exerciseName(i.exerciseId)).join(', ') || 'No exercises'}</Txt>
          <Button kind="secondary" title="Start" label={`Start ${tpl.name}`} disabled={!!active} onPress={() => begin(tpl)} />
        </Card>
      ))}
      {active && templates.length > 0 && <Txt muted>Finish or discard the current workout to start another.</Txt>}
    </Screen>
  );
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(i); }, []);
  return <Txt muted accessibilityLiveRegion="polite">Duration {fmtDuration(now - since)}</Txt>;
}

export function ActiveWorkout() {
  const store = useStore();
  const { active, setActive, finishActive, upsert } = store;
  const nav = useNav();
  if (!active) return <Screen title="Workout"><Txt muted>No workout in progress.</Txt></Screen>;
  const doneSets = active.exercises.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0);

  const finish = async () => {
    const open = unfinishedSets(active);
    if (!doneSets && !(await confirm('No completed sets', 'Mark sets as done with the ✓ button to save them. Finish anyway? The workout will be saved without sets.', 'Finish'))) return;
    if (doneSets && open && !(await confirm('Some sets not completed', `${open} ${open === 1 ? 'set is' : 'sets are'} not marked done and will not be saved. Finish anyway?`, 'Finish'))) return;
    finishActive();
    nav.pop();
  };
  const discard = async () => {
    if (await confirm('Discard workout?', 'Everything logged in this workout will be lost.', 'Discard')) { setActive(null); nav.pop(); }
  };
  const saveTemplate = () => nav.push('nameTemplate', {
    onSave: (name: string) => { upsert('templates', workoutToTemplate(active, name)); notify('Template saved', name); },
  });

  return (
    <Screen title="Workout in progress">
      <Row style={{ justifyContent: 'space-between' }}>
        <Elapsed since={active.startedAt} />
        <Txt muted>{doneSets} {doneSets === 1 ? 'set' : 'sets'} done</Txt>
      </Row>
      <WorkoutEditor live workout={active} onChange={setActive} />
      <Field label="Workout note (optional)" value={active.notes ?? ''} multiline
        onChangeText={(notes) => setActive({ ...active, notes, updatedAt: Date.now() })} />
      <Button title="Finish workout" onPress={finish} />
      {active.exercises.length > 0 && !active.templateId && <Button kind="secondary" title="Save as template" onPress={saveTemplate} />}
      <Button kind="danger" title="Discard workout" onPress={discard} />
    </Screen>
  );
}

export function NameTemplate({ onSave }: { onSave: (name: string) => void }) {
  const [name, setName] = useState('');
  const nav = useNav();
  return (
    <Screen title="Save as template">
      <Field label="Template name" value={name} onChangeText={setName} autoFocus maxLength={60} />
      <Button title="Save" disabled={!name.trim()} onPress={() => { onSave(name.trim()); nav.pop(); }} />
    </Screen>
  );
}

export function PickExercise({ onPick }: { onPick: (id: string) => void }) {
  const { exercises, upsert } = useStore();
  const nav = useNav();
  const t = useTheme();
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const list = useMemo(() => exercises.filter((e) => (!muscle || e.muscle === muscle) && e.name.toLowerCase().includes(q.trim().toLowerCase())), [exercises, q, muscle]);
  const pick = (id: string) => { nav.pop(); onPick(id); };

  if (creating) return <CustomExercise initialName={q} onCancel={() => setCreating(false)} onCreate={(name, m) => {
    const id = uid();
    upsert('exercises', { id, name, muscle: m, custom: true, updatedAt: Date.now() });
    pick(id);
  }} />;

  return (
    <Screen title="Add exercise">
      <Field label="Search exercises" value={q} onChangeText={setQ} placeholder="e.g. squat" autoFocus />
      <View accessibilityLabel="Filter by muscle group" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[null, ...MUSCLES].map((m) => {
          const on = m === muscle;
          return (
            <Pressable key={m ?? 'all'} onPress={() => setMuscle(m)} accessibilityRole="button" accessibilityState={{ selected: on }}
              style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center', borderWidth: 1.5,
                borderColor: on ? t.accent : t.border, backgroundColor: on ? t.accent : t.card }}>
              <Txt style={{ color: on ? t.accentText : t.text, fontSize: 15, fontWeight: on ? '700' : '500' }}>{m ?? 'All'}</Txt>
            </Pressable>
          );
        })}
      </View>
      {list.map((e) => (
        <Pressable key={e.id} onPress={() => pick(e.id)} accessibilityRole="button" accessibilityLabel={`${e.name}, ${e.muscle}`}
          style={({ pressed }) => ({ minHeight: 56, padding: 12, borderRadius: 12, backgroundColor: pressed ? t.field : t.card, borderColor: t.border, borderWidth: 1 })}>
          <Txt style={{ fontWeight: '600' }}>{e.name}</Txt>
          <Txt muted style={{ fontSize: 14 }}>{e.muscle}{e.custom ? ' · Custom' : ''}</Txt>
        </Pressable>
      ))}
      {!list.length && <Txt muted>No exercises match.</Txt>}
      <Button kind="secondary" title="+ Create custom exercise" onPress={() => setCreating(true)} />
    </Screen>
  );
}

function CustomExercise({ initialName, onCreate, onCancel }: { initialName: string; onCreate: (name: string, muscle: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(initialName);
  const [muscle, setMuscle] = useState<string>(MUSCLES[0]);
  const t = useTheme();
  return (
    <Screen title="New exercise">
      <Field label="Exercise name" value={name} onChangeText={setName} maxLength={60} autoFocus />
      <Txt muted>Muscle group</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup">
        {MUSCLES.map((m) => (
          <Pressable key={m} onPress={() => setMuscle(m)} accessibilityRole="radio" accessibilityState={{ checked: m === muscle }}
            style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center', borderWidth: 1.5,
              borderColor: m === muscle ? t.accent : t.border, backgroundColor: m === muscle ? t.accent : t.card }}>
            <Txt style={{ color: m === muscle ? t.accentText : t.text, fontSize: 15 }}>{m}</Txt>
          </Pressable>
        ))}
      </View>
      <Button title="Create and add" disabled={!name.trim()} onPress={() => onCreate(name.trim(), muscle)} />
      <Button kind="ghost" title="Cancel" onPress={onCancel} />
    </Screen>
  );
}
