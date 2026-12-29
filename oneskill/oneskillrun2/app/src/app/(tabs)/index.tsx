import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Card, Empty, IconButton, ListRow, Screen, T } from '@/components/ui';
import { useDataStore } from '@/state/dataStore';
import { useWorkoutStore } from '@/state/workoutStore';
import { createTemplate, duplicateTemplate } from '@/core/templates';
import { completedSetCount, formatDuration, sessionDurationMs } from '@/core/workout';
import { findExercise } from '@/core/exerciseLibrary';
import type { WorkoutTemplate } from '@/core/types';
import { confirm, notify } from '@/lib/dialogs';
import { fmt, s } from '@/i18n';
import { useTheme } from '@/theme';

export default function WorkoutHome() {
  const router = useRouter();
  const t = useTheme();
  const templatesMap = useDataStore((st) => st.data.templates);
  const custom = useDataStore((st) => st.data.exercises);
  const put = useDataStore((st) => st.put);
  const remove = useDataStore((st) => st.remove);
  const active = useWorkoutStore((st) => st.active);
  const startEmpty = useWorkoutStore((st) => st.startEmpty);
  const startFromTemplate = useWorkoutStore((st) => st.startFromTemplate);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const i = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, [active]);

  const templates = Object.values(templatesMap)
    .filter((x) => !x.deleted)
    .sort((a, b) => a.name.localeCompare(b.name));

  const guardActive = () => {
    if (active) {
      notify(s.home.inProgress, s.home.activeExists);
      return true;
    }
    return false;
  };

  const start = (tpl?: WorkoutTemplate) => {
    if (guardActive()) return;
    if (tpl) startFromTemplate(tpl);
    else startEmpty(s.workout.title);
    router.push('/workout');
  };

  const newTemplate = () => {
    const tpl = createTemplate(s.home.newTemplate, Date.now());
    put('templates', tpl);
    router.push({ pathname: '/template/[id]', params: { id: tpl.id, isNew: '1' } });
  };

  const del = async (tpl: WorkoutTemplate) => {
    if (await confirm(s.home.deleteTemplateTitle, fmt(s.home.deleteTemplateMsg, { name: tpl.name }), s.common.delete)) remove('templates', tpl.id);
  };

  return (
    <Screen>
      {active ? (
        <Card style={{ borderColor: t.primary, borderWidth: 2 }}>
          <T kind="heading">{s.home.inProgress}</T>
          <T kind="muted">
            {active.name} · {formatDuration(sessionDurationMs(active))} · {fmt(s.history.sets, { n: completedSetCount(active) })}
          </T>
          <Button title={s.home.resume} icon="play" onPress={() => router.push('/workout')} />
        </Card>
      ) : (
        <Button title={s.home.startEmpty} icon="add-circle" onPress={() => start()} />
      )}

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T kind="heading">{s.home.templates}</T>
        <Button title={s.home.newTemplate} icon="add" variant="secondary" compact onPress={newTemplate} />
      </View>

      {templates.length === 0 ? (
        <Card>
          <Empty text={s.home.noTemplates} />
        </Card>
      ) : (
        templates.map((tpl) => (
          <Card key={tpl.id}>
            <ListRow
              title={tpl.name}
              subtitle={
                tpl.exercises.length
                  ? tpl.exercises.map((e) => findExercise(custom, e.exerciseId)?.name ?? s.common.unknownExercise).join(', ')
                  : fmt(s.home.exercisesCount, { n: 0 })
              }
              onPress={() => router.push({ pathname: '/template/[id]', params: { id: tpl.id } })}
              accessibilityLabel={`${s.common.edit} ${tpl.name}`}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Button title={s.home.start} icon="play" compact style={{ flex: 1 }} onPress={() => start(tpl)} accessibilityLabel={`${s.home.start} ${tpl.name}`} />
              <IconButton icon="create-outline" label={`${s.common.edit} ${tpl.name}`} onPress={() => router.push({ pathname: '/template/[id]', params: { id: tpl.id } })} />
              <IconButton
                icon="copy-outline"
                label={`${s.home.duplicate} ${tpl.name}`}
                onPress={() => put('templates', duplicateTemplate(tpl, Date.now(), s.template.copySuffix))}
              />
              <IconButton icon="trash-outline" color={t.danger} label={`${s.common.delete} ${tpl.name}`} onPress={() => del(tpl)} />
            </View>
          </Card>
        ))
      )}

      <Button title={s.home.browseLibrary} icon="library-outline" variant="ghost" onPress={() => router.push({ pathname: '/pick-exercise', params: { target: 'browse' } })} />
    </Screen>
  );
}
