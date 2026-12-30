import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import { MUSCLE_GROUPS, searchExercises } from '@/core/library';
import type { MuscleGroup } from '@/core/types';
import { addExercise } from '@/core/workout';
import { t } from '@/i18n';
import { allExercises, useStore } from '@/store';
import { Button, Card, Chip, Input, Row, Screen, T } from '@/ui';

// Exercise picker. target = "active" | "session:<id>" | "template:<id>".
export default function Pick() {
  const { target = 'active' } = useLocalSearchParams<{ target?: string }>();
  const custom = useStore((s) => s.exercises);
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null);
  const [newMuscle, setNewMuscle] = useState<MuscleGroup | null>(null);
  const list = useMemo(() => searchExercises(allExercises(custom), query, muscle), [custom, query, muscle]);

  const choose = (exerciseId: string) => {
    const s = useStore.getState();
    const [kind, id] = target.split(':');
    if (kind === 'template') {
      const tpl = s.templates.find((x) => x.id === id);
      if (tpl) s.saveTemplate({ ...tpl, items: [...tpl.items, { exerciseId }] });
    } else if (kind === 'session') {
      const sess = s.sessions.find((x) => x.id === id);
      if (sess) s.saveSession(addExercise(sess, exerciseId, s.sessions.filter((x) => x.id !== id)));
    } else if (s.active) {
      s.updateActive(addExercise(s.active, exerciseId, s.sessions));
    }
    router.back();
  };

  const createCustom = () => {
    if (!query.trim() || !newMuscle) return;
    choose(useStore.getState().addExercise(query, newMuscle).id);
  };

  return (
    <Screen>
      <Input value={query} onChangeText={setQuery} placeholder={t('Search exercises')} accessibilityLabel={t('Search exercises')} autoFocus />
      <Row>
        <Chip label={t('All')} selected={!muscle} onPress={() => setMuscle(null)} />
        {MUSCLE_GROUPS.map((m) => <Chip key={m} label={t(m)} selected={muscle === m} onPress={() => setMuscle(muscle === m ? null : m)} />)}
      </Row>

      {list.map((e) => (
        <Card key={e.id} onPress={() => choose(e.id)} accessibilityLabel={t('Add {name}', { name: e.name })} style={{ paddingVertical: 14 }}>
          <T>{e.name}</T>
          <T kind="secondary">{t(e.muscle)}{e.custom ? ` · ${t('Custom')}` : ''}</T>
        </Card>
      ))}
      {list.length === 0 && <T kind="secondary">{t('No exercise matches.')}</T>}

      <Card>
        <T kind="heading">{t('Add a custom exercise')}</T>
        <T kind="secondary">{query.trim() ? t('Name: {name}. Choose its muscle group:', { name: query.trim() }) : t('Type the name in the search box above, then choose its muscle group.')}</T>
        <Row>{MUSCLE_GROUPS.map((m) => <Chip key={m} label={t(m)} selected={newMuscle === m} onPress={() => setNewMuscle(m)} />)}</Row>
        <Button title={t('Create and add')} disabled={!query.trim() || !newMuscle} onPress={createCustom} />
      </Card>
    </Screen>
  );
}
