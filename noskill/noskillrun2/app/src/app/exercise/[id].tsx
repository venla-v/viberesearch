import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ExerciseProgress } from '../../components/ExerciseProgress';
import { RangeSelector } from '../../components/RangeSelector';
import { Card, H1, H2, ListItem, Muted, Screen } from '../../components/ui';
import { exerciseHistory } from '../../core/history';
import type { Range } from '../../core/stats';
import { formatWeight } from '../../core/units';
import { formatDate, t } from '../../i18n';
import { useExerciseName, useUnit } from '../../lib/hooks';
import { useData } from '../../store/data';

/** FR-22: full history of a single exercise, with progress and prediction. */
export default function ExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const unit = useUnit();
  const name = useExerciseName()(id);
  const sessions = useData((s) => s.sessions);
  const history = useMemo(() => exerciseHistory(id, sessions), [id, sessions]);
  const [range, setRange] = useState<Range>('6months');

  return (
    <Screen>
      <Stack.Screen options={{ title: name }} />
      <H1>{name}</H1>
      <RangeSelector value={range} onChange={setRange} />
      <Card>
        <ExerciseProgress exerciseId={id} range={range} />
      </Card>
      <Card>
        <H2>{t('history.exerciseHistory')}</H2>
        {history.length === 0 ? <Muted>{t('history.noExerciseHistory')}</Muted> : null}
        {history.map((h) => (
          <ListItem
            key={h.sessionId}
            title={`${formatDate(h.date)} · ${h.sessionName}`}
            subtitle={`${h.sets.map((s) => `${formatWeight(s.weightKg, unit)} × ${s.reps}`).join(', ')}\n${t('history.topSet')} ${formatWeight(h.topSetKg, unit)}${h.bestE1RMKg ? ` · ${t('history.e1rm')} ${formatWeight(h.bestE1RMKg, unit, true, 1)}` : ''}`}
            onPress={() => router.push({ pathname: '/session/[id]', params: { id: h.sessionId } })}
          />
        ))}
      </Card>
    </Screen>
  );
}
