import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { t } from '../i18n';
import { useTheme } from '../theme';
import { IconButton } from './ui';

/**
 * When a stack screen is opened directly (page reload on web, deep link), there is no
 * screen to go back to. Show a header button that returns to the tabs instead.
 */
export function HomeFallback({ to = '/' }: { to?: '/' | '/history' | '/settings' | '/exercises' }) {
  const th = useTheme();
  if (router.canGoBack()) return null;
  return (
    <Stack.Screen
      options={{
        headerLeft: () => (
          <IconButton label={t('common.back')} onPress={() => router.replace(to)}>
            <Ionicons name="chevron-back" size={26} color={th.primary} />
          </IconButton>
        ),
      }}
    />
  );
}
