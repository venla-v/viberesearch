import { router, Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { Icon } from '@/components/Icon';
import { Button, Card, confirm, notify, Row, Screen, Text } from '@/components/ui';
import { personalBests, recordsBeaten, setSummary } from '@/core/history';
import { formatNumber, formatWeight, kgToUnit } from '@/core/units';
import { durationMs, formatDuration, templateFromWorkout } from '@/core/workout';
import { formatDate, formatTime, t } from '@/i18n';
import { exerciseById, useApp } from '@/store/store';
import { space, useTheme } from '@/theme';

export default function WorkoutDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const data = useApp((s) => s.data);
  const deleteWorkout = useApp((s) => s.deleteWorkout);
  const saveTemplate = useApp((s) => s.saveTemplate);
  const unit = data.settings.settings.unit;
  const w = data.workouts[id];

  if (!w) {
    return (
      <Screen>
        <Text variant="muted">{t('history.notFound')}</Text>
      </Screen>
    );
  }
  const all = Object.values(data.workouts);
  const totals = setSummary(w.exercises.flatMap((e) => e.sets));
  const date = formatDate(w.startedAt, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  async function remove() {
    if (await confirm(t('history.deleteTitle'), t('history.deleteBody', { name: w.name, date }))) {
      deleteWorkout(w.id);
      router.back();
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: w.name }} />
      <View style={{ gap: 4 }}>
        <Text variant="title">{w.name}</Text>
        <Text variant="muted">{date} · {formatTime(w.startedAt)}–{w.endedAt ? formatTime(w.endedAt) : ''}</Text>
      </View>
      <Row style={{ gap: space.md }}>
        <Card style={{ flex: 1 }}>
          <Text variant="small">{t('history.duration')}</Text>
          <Text variant="number" testID="detail-duration">{formatDuration(durationMs(w))}</Text>
        </Card>
        <Card style={{ flex: 1 }}>
          <Text variant="small">{t('progress.sets')}</Text>
          <Text variant="number">{w.exercises.reduce((n, e) => n + e.sets.length, 0)}</Text>
        </Card>
        <Card style={{ flex: 1 }}>
          <Text variant="small">{t('history.volume')}</Text>
          <Text variant="number">{formatWeight(totals.volumeKg, unit)}</Text>
        </Card>
      </Row>
      {w.note ? <Text>{w.note}</Text> : null}
      {w.exercises.map((we) => {
        const ex = exerciseById(data, we.exerciseId);
        // Records are judged against workouts before this one.
        const bests = personalBests(all.filter((o) => o.startedAt < w.startedAt), we.exerciseId);
        return (
          <Card key={we.id}>
            <Text variant="heading" role="link" onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: we.exerciseId } })}>
              {ex?.name ?? t('exercise.unknown')}
            </Text>
            {we.note ? <Text variant="muted">{we.note}</Text> : null}
            {we.sets.map((s, i) => {
              const rec = recordsBeaten(s, bests);
              return (
                <Row key={s.id}>
                  <Text variant="number" style={{ width: 30 }}>{i + 1}</Text>
                  <Text variant="number" style={{ flex: 1 }}>
                    {s.reps ?? '–'} × {s.weightKg == null ? '–' : `${formatNumber(kgToUnit(s.weightKg, unit), 1)} ${unit}`}
                  </Text>
                  {rec.length ? (
                    <Row style={{ gap: 4 }}>
                      <Icon name="trophy" color={c.record} size={16} />
                      <Text variant="small" style={{ color: c.record, fontWeight: '700' }}>{t('workout.record')}</Text>
                    </Row>
                  ) : null}
                </Row>
              );
            })}
          </Card>
        );
      })}
      <Button icon="edit" title={t('common.edit')} onPress={() => router.push({ pathname: '/history/edit/[id]', params: { id: w.id } })} testID="edit-workout" />
      <Button
        icon="copy"
        title={t('history.saveAsTemplate')}
        testID="save-as-template"
        onPress={() => {
          saveTemplate(templateFromWorkout(w, w.name, Date.now()));
          notify(t('history.templateSaved', { name: w.name }));
        }}
      />
      <Button kind="danger" icon="trash" title={t('common.delete')} onPress={remove} testID="delete-workout" />
    </Screen>
  );
}
