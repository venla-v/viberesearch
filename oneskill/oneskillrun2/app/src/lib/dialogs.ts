import { Alert, Platform } from 'react-native';
import { s } from '@/i18n';

/**
 * Cross-platform confirmation (NFR-5). react-native-web's Alert has no buttons, so the
 * browser's confirm dialog is used on web.
 */
export function confirm(title: string, message: string, confirmLabel = s.common.confirm, destructive = true): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: s.common.cancel, style: 'cancel', onPress: () => resolve(false) },
      { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }),
  );
}

/** Three-way choice; resolves to the chosen index, or -1 when cancelled. */
export function choose(title: string, message: string, options: string[]): Promise<number> {
  if (Platform.OS === 'web') {
    // Browser confirm only has OK/Cancel: ask for each option in turn.
    for (let i = 0; i < options.length; i++) {
      if (window.confirm(`${title}\n\n${message}\n\nOK = "${options[i]}"${i < options.length - 1 ? '\nCancel = more options' : ''}`)) return Promise.resolve(i);
    }
    return Promise.resolve(-1);
  }
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      ...options.map((text, i) => ({ text, onPress: () => resolve(i) })),
      { text: s.common.cancel, style: 'cancel' as const, onPress: () => resolve(-1) },
    ]),
  );
}

export function notify(title: string, message = ''): void {
  if (Platform.OS === 'web') window.alert(message ? `${title}\n\n${message}` : title);
  else Alert.alert(title, message);
}
