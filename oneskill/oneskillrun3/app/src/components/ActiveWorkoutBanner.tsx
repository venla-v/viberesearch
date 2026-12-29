import { router } from 'expo-router';
import { formatAgo, t } from '../i18n';
import { useStore } from '../state/store';
import { useTheme } from '../theme';
import { Button, Card, Txt } from './ui';
import { useNow } from '../hooks';

export function ActiveWorkoutBanner() {
  const active = useStore((s) => s.active);
  const th = useTheme();
  const now = useNow();
  if (!active) return null;
  return (
    <Card style={{ borderColor: th.primary, borderWidth: 2 }}>
      <Txt variant="h3">{t('home.resume')}</Txt>
      <Txt variant="muted" style={{ marginBottom: 10 }}>
        {t('home.resumeHint', { name: active.name, time: formatAgo(now - active.startedAt) })}
      </Txt>
      <Button title={t('home.resume')} large onPress={() => router.push('/workout')} />
    </Card>
  );
}

