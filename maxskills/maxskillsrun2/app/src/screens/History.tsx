import React from 'react';
import { useStore } from '../store';
import { useNav } from '../nav';
import { t } from '../i18n';
import { Body, Btn, Card, confirm, fmtDate, fmtDateTime, H2, Muted, Row, Screen } from '../ui';
import { exerciseHistory, finishedSessions } from '../core/history';
import { durationMs } from '../core/workout';
import { estimated1RM } from '../core/stats';
import { formatWeight } from '../core/units';
import { exName } from './Exercises';
import { PressableCard } from './Workout';

const minutes = (ms: number) => t.workout.elapsed(Math.round(ms / 60000));

export function HistoryScreen() {
  const { data } = useStore();
  const nav = useNav();
  const list = finishedSessions(data.sessions);
  const tplName = (id?: string) => data.templates.find(x => x.id === id && !x.deleted)?.name ?? t.history.untitled;
  return (
    <Screen title={t.history.title}>
      {!list.length && <Muted>{t.history.empty}</Muted>}
      {list.map(s => {
        const sets = s.exercises.reduce((n, e) => n + e.sets.filter(x => x.completed).length, 0);
        return (
          <PressableCard key={s.id} onPress={() => nav.push({ name: 'session', id: s.id })}
            a11y={`${tplName(s.templateId)}, ${fmtDateTime(s.startedAt)}, ${minutes(durationMs(s))}, ${t.history.sets(sets)}`}>
            <Body style={{ fontWeight: '700' }}>{tplName(s.templateId)}</Body>
            <Muted>{fmtDateTime(s.startedAt)} · {minutes(durationMs(s))} · {t.history.sets(sets)}</Muted>
            <Muted>{s.exercises.map(e => exName(data, e.exerciseId)).join(', ')}</Muted>
          </PressableCard>
        );
      })}
    </Screen>
  );
}

export function SessionScreen({ id }: { id: string }) {
  const { data, remove } = useStore();
  const nav = useNav();
  const s = data.sessions.find(x => x.id === id && !x.deleted);
  if (!s) return <Screen title={t.history.title} onBack={nav.pop}><Muted>{t.history.empty}</Muted></Screen>;
  const unit = data.settings.unit;
  return (
    <Screen title={fmtDate(s.startedAt)} onBack={nav.pop}>
      <Muted>{fmtDateTime(s.startedAt)} – {new Date(s.endedAt!).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} · {minutes(durationMs(s))}</Muted>
      {!!s.note && <Body>{s.note}</Body>}
      {s.exercises.map(e => (
        <Card key={e.id}>
          <Btn kind="plain" label={`${exName(data, e.exerciseId)} ›`} a11y={`${t.history.exerciseHistory}: ${exName(data, e.exerciseId)}`}
            onPress={() => nav.push({ name: 'exercise', id: e.exerciseId })} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
          {e.sets.map((x, i) => (
            <Body key={x.id}>{i + 1}. {formatWeight(x.weightKg, unit)} {unit} × {x.reps} {x.completed ? '✓' : `(${t.history.notDone})`}</Body>
          ))}
          {!!e.note && <Muted>{e.note}</Muted>}
        </Card>
      ))}
      <Row>
        <Btn label={t.common.edit} onPress={() => nav.push({ name: 'editSession', id })} />
        <Btn kind="danger" label={t.common.delete} onPress={() => confirm(t.history.deleteTitle, t.history.deleteMsg, t.common.delete, () => {
          remove('sessions', id);
          nav.pop();
        })} />
      </Row>
    </Screen>
  );
}

/** FR-22 */
export function ExerciseHistoryScreen({ id }: { id: string }) {
  const { data } = useStore();
  const nav = useNav();
  const unit = data.settings.unit;
  const hist = exerciseHistory(data.sessions, id);
  return (
    <Screen title={exName(data, id)} onBack={nav.pop}>
      <H2>{t.history.exerciseHistory}</H2>
      {!hist.length && <Muted>{t.history.noExerciseHistory}</Muted>}
      {hist.map(p => {
        const best = Math.max(...p.sets.map(s => estimated1RM(s.weightKg, s.reps)));
        return (
          <PressableCard key={p.sessionId} onPress={() => nav.push({ name: 'session', id: p.sessionId })} a11y={fmtDate(p.date)}>
            <Body style={{ fontWeight: '700' }}>{fmtDate(p.date)}</Body>
            <Body>{p.sets.map(s => `${formatWeight(s.weightKg, unit)}×${s.reps}`).join(', ')}</Body>
            <Muted>{t.stats.e1rm}: {formatWeight(best, unit)} {unit}</Muted>
          </PressableCard>
        );
      })}
    </Screen>
  );
}
