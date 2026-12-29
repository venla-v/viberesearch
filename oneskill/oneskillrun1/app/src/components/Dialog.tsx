import React, { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';
import { t } from '../i18n';
import { useTheme } from './theme';
import { Button } from './ui';

/**
 * Cross-platform dialogs. React Native's Alert does nothing on web, so the app
 * uses its own accessible modal for confirmations (NFR-5) on every platform.
 */
export interface DialogButton {
  label: string;
  variant?: 'primary' | 'secondary' | 'danger';
  value: string;
}

interface DialogRequest {
  title: string;
  message?: string;
  buttons: DialogButton[];
  resolve: (value: string | null) => void;
}

interface DialogState {
  queue: DialogRequest[];
  toast: string | null;
}

const useDialogStore = create<DialogState>(() => ({ queue: [], toast: null }));

export function showDialog(title: string, message: string | undefined, buttons: DialogButton[]): Promise<string | null> {
  return new Promise((resolve) => {
    useDialogStore.setState((s) => ({ queue: [...s.queue, { title, message, buttons, resolve }] }));
  });
}

/** Asks for confirmation of a destructive action. Resolves true when confirmed. */
export async function confirmDestructive(title: string, message: string, confirmLabel: string): Promise<boolean> {
  const r = await showDialog(title, message, [
    { label: t('common.cancel'), value: 'cancel', variant: 'secondary' },
    { label: confirmLabel, value: 'ok', variant: 'danger' },
  ]);
  return r === 'ok';
}

export function showInfo(title: string, message?: string): Promise<string | null> {
  return showDialog(title, message, [{ label: t('common.ok'), value: 'ok', variant: 'primary' }]);
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function showToast(message: string) {
  useDialogStore.setState({ toast: message });
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => useDialogStore.setState({ toast: null }), 3500);
}

export function DialogHost() {
  const th = useTheme();
  const current = useDialogStore((s) => s.queue[0]);
  const toast = useDialogStore((s) => s.toast);

  const close = (value: string | null) => {
    if (!current) return;
    useDialogStore.setState((s) => ({ queue: s.queue.slice(1) }));
    current.resolve(value);
  };

  useEffect(
    () => () => {
      if (toastTimer) clearTimeout(toastTimer);
    },
    [],
  );

  return (
    <>
      <Modal visible={!!current} transparent animationType="fade" onRequestClose={() => close(null)}>
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => close(null)}
            accessibilityLabel={t('common.close')}
            importantForAccessibility="no"
            accessibilityElementsHidden
          />
          <View
            style={[styles.dialog, { backgroundColor: th.card, borderColor: th.border }]}
            accessibilityRole="alert"
            accessibilityViewIsModal
            aria-modal
          >
            <Text accessibilityRole="header" style={[styles.title, { color: th.text }]}>
              {current?.title}
            </Text>
            {current?.message ? <Text style={[styles.message, { color: th.text }]}>{current.message}</Text> : null}
            {current?.buttons.map((b) => (
              <Button key={b.value} label={b.label} variant={b.variant ?? 'secondary'} onPress={() => close(b.value)} />
            ))}
          </View>
        </View>
      </Modal>
      {toast ? (
        <View pointerEvents="none" style={styles.toastWrap} accessibilityLiveRegion="polite">
          <View style={[styles.toast, { backgroundColor: th.text }]}>
            <Text style={{ color: th.bg, fontSize: 16, fontWeight: '600' }} accessibilityRole="alert">
              {toast}
            </Text>
          </View>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  dialog: { width: '100%', maxWidth: 420, borderRadius: 16, borderWidth: 1, padding: 20 },
  title: { fontSize: 20, fontWeight: '800', marginBottom: 8 },
  message: { fontSize: 16, lineHeight: 22, marginBottom: 14 },
  toastWrap: { position: 'absolute', bottom: 90, left: 0, right: 0, alignItems: 'center', paddingHorizontal: 16 },
  toast: { paddingHorizontal: 18, paddingVertical: 12, borderRadius: 12, maxWidth: 520 },
});
