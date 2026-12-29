import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { formatDuration } from '../core/units';
import { strings } from '../i18n';
import { Button } from './components';
import { useTheme } from './theme';

const s = strings.workout;

/** FR-15: optional rest timer, started when a set is completed. */
export function useRestTimer() {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const announced = useRef(false);
  useEffect(() => {
    if (endsAt == null) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [endsAt]);
  const remaining = endsAt == null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));
  useEffect(() => {
    if (remaining === 0 && !announced.current) {
      announced.current = true;
      AccessibilityInfo.announceForAccessibility(s.restDone);
    }
  }, [remaining]);
  const start = useCallback((sec: number) => {
    announced.current = false;
    setNow(Date.now());
    setEndsAt(Date.now() + sec * 1000);
  }, []);
  const stop = useCallback(() => setEndsAt(null), []);
  const adjust = useCallback((d: number) => setEndsAt((e) => (e == null ? e : Math.max(Date.now(), e + d * 1000))), []);
  return { remaining, start, stop, adjust };
}

export function RestTimer({ timer }: { timer: ReturnType<typeof useRestTimer> }) {
  const theme = useTheme();
  if (timer.remaining == null) return null;
  const done = timer.remaining === 0;
  return (
    <View style={[styles.bar, { backgroundColor: theme.card, borderColor: done ? theme.success : theme.primary }]}>
      <Text
        accessibilityLiveRegion="polite"
        style={{ color: theme.text, fontSize: 20, fontWeight: '800', flex: 1 }}
      >
        {done ? s.restDone : `${s.rest} ${formatDuration(timer.remaining)}`}
      </Text>
      {!done ? (
        <>
          <Button compact variant="secondary" label={s.restSub} accessibilityLabel="Subtract 15 seconds" onPress={() => timer.adjust(-15)} />
          <Button compact variant="secondary" label={s.restAdd} accessibilityLabel="Add 15 seconds" onPress={() => timer.adjust(15)} style={{ marginLeft: 6 }} />
        </>
      ) : null}
      <Button compact variant="ghost" label={done ? strings.common.close : s.restSkip} onPress={timer.stop} style={{ marginLeft: 6 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 16,
    borderWidth: 2,
    borderRadius: 14,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: 736,
    alignSelf: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
});
