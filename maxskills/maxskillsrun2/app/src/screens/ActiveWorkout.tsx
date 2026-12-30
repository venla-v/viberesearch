import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../store';
import { useNav } from '../nav';
import { t } from '../i18n';
import { useTheme } from '../theme';
import { Body, Btn, Card, confirm, Field, Muted, notify, NumberField, Row, Screen, fmtDate } from '../ui';
import { Session } from '../core/types';
import {
  addExercise, addSet, deleteSet, finishWorkout, moveExercise, removeExercise, setExerciseNote, templateFromSession, updateSet,
} from '../core/workout';
import { lastPerformance } from '../core/history';
import { formatWeight, fromDisplay, toDisplay } from '../core/units';
import { ExercisePicker, exName } from './Exercises';

export function useNow(ms = 30000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** Shared editor for the active workout and for editing a finished one (FR-8, FR-9, FR-10, FR-21). */
function SessionEditor({ session, onChange }: { session: Session; onChange: (s: Session) => void }) {
  const { data } = useStore();
  const c = useTheme();
  const unit = data.settings.unit;
  const [picking, setPicking] = useState(false);
  // Previous results come from workouts before this one, so editing an old workout shows what came before it.
  const before = data.sessions.filter(s => s.id !== session.id && s.startedAt < session.startedAt);

  return (
    <>
      {!session.exercises.length && <Muted>{t.workout.empty}</Muted>}
      {session.exercises.map((se, i) => {
        const name = exName(data, se.exerciseId);
        const last = lastPerformance(before, se.exerciseId);
        return (
          <Card key={se.id}>
            <Row style={{ flexWrap: 'nowrap' }}>
              <Body style={{ fontWeight: '700', fontSize: 18, flex: 1 }}>{name}</Body>
              <Btn small label="↑" a11y={`${t.common.moveUp} ${name}`} disabled={i === 0} onPress={() => onChange(moveExercise(session, i, -1))} />
              <Btn small label="↓" a11y={`${t.common.moveDown} ${name}`} disabled={i === session.exercises.length - 1} onPress={() => onChange(moveExercise(session, i, 1))} />
              <Btn small kind="plain" label="✕" a11y={t.workout.removeExercise(name)} onPress={() => onChange(removeExercise(session, se.id))} />
            </Row>
            {/* FR-18: last time's numbers, right where they are needed */}
            <Muted>{last
              ? t.workout.lastTime(fmtDate(last.date), last.sets.map(s => `${formatWeight(s.weightKg, unit)}×${s.reps}`).join(', '))
              : t.workout.firstTime}</Muted>
            <Row style={{ flexWrap: 'nowrap' }}>
              <Text style={{ width: 28, color: c.muted, fontSize: 13 }}>{t.workout.set}</Text>
              <Text style={{ flex: 1, color: c.muted, fontSize: 13, textAlign: 'center' }}>{t.workout.weight(unit)}</Text>
              <Text style={{ flex: 1, color: c.muted, fontSize: 13, textAlign: 'center' }}>{t.workout.reps}</Text>
              <View style={{ width: 104 }} />
            </Row>
            {se.sets.map((set, n) => (
              <Row key={set.id} style={{ flexWrap: 'nowrap', backgroundColor: set.completed ? c.input : 'transparent', borderRadius: 10 }}>
                <Text style={{ width: 28, color: c.text, fontSize: 17, textAlign: 'center' }}>{n + 1}</Text>
                <NumberField label={`${t.workout.set} ${n + 1} ${t.workout.weight(unit)}`} style={{ flex: 1 }}
                  value={+toDisplay(set.weightKg, unit).toFixed(1)}
                  onCommit={v => onChange(updateSet(session, se.id, set.id, { weightKg: fromDisplay(v, unit) }))} />
                <NumberField label={`${t.workout.set} ${n + 1} ${t.workout.reps}`} style={{ flex: 1 }} value={set.reps}
                  onCommit={v => onChange(updateSet(session, se.id, set.id, { reps: v }))} />
                {/* Completed state uses a symbol and fill, not colour alone (NFR-6). */}
                <Pressable onPress={() => onChange(updateSet(session, se.id, set.id, { completed: !set.completed }))}
                  accessibilityRole="checkbox" accessibilityState={{ checked: set.completed }}
                  accessibilityLabel={set.completed ? t.workout.markUndone(n + 1) : t.workout.markDone(n + 1)}
                  style={{ width: 56, height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: set.completed ? c.success : c.card, borderWidth: 2, borderColor: set.completed ? c.success : c.border }}>
                  <Text style={{ fontSize: 22, color: set.completed ? '#fff' : c.muted, fontWeight: '700' }}>{set.completed ? '✓' : '○'}</Text>
                </Pressable>
                <Btn small kind="plain" label="🗑" a11y={t.workout.deleteSet(n + 1)} onPress={() => onChange(deleteSet(session, se.id, set.id))} />
              </Row>
            ))}
            <Btn small label={`+ ${t.workout.addSet}`} a11y={`${t.workout.addSet}, ${name}`} onPress={() => onChange(addSet(session, se.id))} />
            <Field label={`${t.workout.note}, ${name}`} placeholder={t.workout.notePlaceholder} value={se.note ?? ''}
              onChangeText={v => onChange(setExerciseNote(session, se.id, v))} style={{ minHeight: 44, fontSize: 15 }} />
          </Card>
        );
      })}
      <Btn label={`+ ${t.workout.addExercise}`} onPress={() => setPicking(true)} />
      <Field label={t.workout.note} placeholder={t.workout.notePlaceholder} value={session.note ?? ''}
        onChangeText={note => onChange({ ...session, note })} multiline style={{ minHeight: 64, paddingTop: 12 }} />
      <ExercisePicker visible={picking} onClose={() => setPicking(false)}
        onPick={id => { onChange(addExercise(session, before, id)); setPicking(false); }} />
    </>
  );
}

const hasCompleted = (s: Session) => s.exercises.some(e => e.sets.some(x => x.completed));

export function ActiveWorkoutScreen() {
  const { data, update, upsert } = useStore();
  const nav = useNav();
  const now = useNow(15000);
  const s = data.active;
  if (!s) return <Screen title={t.workout.title} onBack={nav.pop}><Muted>{t.workout.empty}</Muted></Screen>;
  const tplName = data.templates.find(x => x.id === s.templateId && !x.deleted)?.name;

  const finish = () => {
    if (!hasCompleted(s)) return notify(t.workout.finishEmpty);
    const done = finishWorkout(s);
    update(d => ({ ...d, active: undefined, sessions: [...d.sessions, done] }));
    nav.reset('history', { name: 'session', id: done.id });
  };
  const discard = () => confirm(t.workout.discardTitle, t.workout.discardMsg, t.workout.discard, () => {
    update(d => ({ ...d, active: undefined }));
    nav.reset('workout');
  });
  const saveTemplate = () => {
    const name = tplName ?? `${t.workout.title} ${fmtDate(s.startedAt)}`;
    upsert('templates', templateFromSession(s, name));
    notify(`${t.workout.templateSaved} "${name}"`);
  };

  return (
    <Screen title={`${tplName ?? t.workout.title} · ${t.workout.elapsed(Math.floor((now - s.startedAt) / 60000))}`} onBack={nav.pop}
      right={<Btn small kind="primary" label={t.workout.finish} onPress={finish} />}>
      <SessionEditor session={s} onChange={next => update(d => ({ ...d, active: next }))} />
      <Row>
        {!s.templateId && s.exercises.length > 0 && <Btn label={t.workout.saveTemplate} onPress={saveTemplate} />}
        <Btn kind="danger" label={t.workout.discard} onPress={discard} />
      </Row>
    </Screen>
  );
}

export function EditSessionScreen({ id }: { id: string }) {
  const { data, upsert } = useStore();
  const nav = useNav();
  const original = data.sessions.find(x => x.id === id && !x.deleted);
  const [s, setS] = useState(original);
  if (!s) return <Screen title={t.history.title} onBack={nav.pop}><Muted>{t.history.empty}</Muted></Screen>;
  return (
    <Screen title={`${t.common.edit} · ${fmtDate(s.startedAt)}`} onBack={nav.pop}
      right={<Btn small kind="primary" label={t.common.save} onPress={() => { upsert('sessions', s); nav.pop(); }} />}>
      <SessionEditor session={s} onChange={setS} />
    </Screen>
  );
}
