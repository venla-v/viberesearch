import { Alert, Platform } from 'react-native';

import { t } from '@/i18n';

/** Cross-platform confirmation for destructive actions (NFR-5). Alert has no buttons on web. */
export function confirm(message: string, okLabel = t('common.delete')): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(message));
  return new Promise((resolve) =>
    Alert.alert('', message, [
      { text: t('common.cancel'), style: 'cancel', onPress: () => resolve(false) },
      { text: okLabel, style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }));
}

export function notify(message: string) {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert('', message);
}
