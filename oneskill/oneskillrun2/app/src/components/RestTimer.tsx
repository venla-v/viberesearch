import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, T } from './ui';
import { useWorkoutStore } from '@/state/workoutStore';
import { formatDuration } from '@/core/workout';
import { s } from '@/i18n';
import { useTheme } from '@/theme';

/** Optional rest timer between sets (FR-15). The end time is persisted with the workout. */
export function RestTimer() {
  const t = useTheme();
  const endsAt = useWorkoutStore((st) => st.restEndsAt);
  const setRest = useWorkoutStore((st) => st.setRest);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!endsAt) return;
    const i = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(i);
  }, [endsAt]);
  if (!endsAt) return null;
  const left = endsAt - now;
  const over = left <= 0;
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, backgroundColor: over ? t.successBg : t.cardAlt, borderTopWidth: 1, borderColor: t.border }}
      accessibilityLiveRegion="polite"
    >
      <Ionicons name={over ? 'notifications' : 'hourglass-outline'} size={22} color={t.text} />
      <T style={{ flex: 1, fontWeight: '700', fontSize: 18 }} accessibilityLabel={over ? s.workout.restDone : `${s.workout.rest} ${formatDuration(left)}`}>
        {over ? s.workout.restDone : `${s.workout.rest} ${formatDuration(left + 999)}`}
      </T>
      {!over ? <Button compact variant="secondary" title="−15s" accessibilityLabel="Minus 15 seconds" onPress={() => setRest(endsAt - 15000)} /> : null}
      {!over ? <Button compact variant="secondary" title="+15s" accessibilityLabel="Plus 15 seconds" onPress={() => setRest(endsAt + 15000)} /> : null}
      <Button compact variant={over ? 'primary' : 'ghost'} title={over ? s.common.close : s.workout.restSkip} onPress={() => setRest(null)} />
    </View>
  );
}
