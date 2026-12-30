import { useEffect, useRef } from 'react';
import { Platform, Vibration, View } from 'react-native';
import { formatClock } from '@/core/workout';
import { t } from '@/i18n';
import { useApp } from '@/store/store';
import { radius, space, useTheme } from '@/theme';
import { Button, Row, Text } from './ui';
import { useNow } from './useNow';

/** Optional rest timer (FR-15). Ticks only while running, to keep battery use low (NFR-11). */
export function RestTimer() {
  const { c } = useTheme();
  const rest = useApp((s) => s.restTimer);
  const adjust = useApp((s) => s.adjustRest);
  const stop = useApp((s) => s.stopRest);
  const now = useNow(500, !!rest);
  const left = rest ? rest.endsAt - now : 0;
  const buzzed = useRef(false);

  useEffect(() => {
    if (!rest) buzzed.current = false;
    else if (left <= 0 && !buzzed.current) {
      buzzed.current = true;
      if (Platform.OS !== 'web') Vibration.vibrate(400);
    }
  }, [rest, left]);

  if (!rest) return null;
  const over = left <= 0;
  const pct = Math.max(0, Math.min(1, left / (rest.total * 1000)));
  return (
    <View
      testID="rest-timer"
      role="timer"
      aria-live="polite"
      accessibilityLabel={over ? t('rest.over') : t('rest.label', { time: formatClock(left) })}
      style={{ backgroundColor: c.surface, borderTopColor: c.border, borderTopWidth: 1, padding: space.md, gap: space.sm }}
    >
      <View style={{ height: 6, backgroundColor: c.surface2, borderRadius: radius.sm, overflow: 'hidden' }}>
        <View style={{ height: 6, width: `${pct * 100}%`, backgroundColor: c.accent }} />
      </View>
      <Row>
        <Text variant="number" style={{ fontSize: 24, flex: 1 }}>
          {over ? t('rest.over') : `${t('rest.title')} ${formatClock(left)}`}
        </Text>
        <Button title={t('rest.sub')} onPress={() => adjust(-15)} accessibilityLabel={t('rest.sub')} />
        <Button title={t('rest.add')} onPress={() => adjust(15)} accessibilityLabel={t('rest.add')} />
        <Button title={over ? t('common.close') : t('rest.skip')} kind="ghost" onPress={stop} testID="rest-skip" />
      </Row>
    </View>
  );
}
