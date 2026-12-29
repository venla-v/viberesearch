import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';
import { t } from '../i18n';
import { space, useTheme } from '../theme';
import { Button, Field } from './ui';

export interface DialogButton {
  label: string;
  value: string;
  kind?: 'primary' | 'secondary' | 'danger';
}

interface DialogRequest {
  id: number;
  title: string;
  message?: string;
  buttons: DialogButton[];
  input?: { label: string; initial?: string; placeholder?: string };
  resolve(result: { button: string; text: string }): void;
}

const useDialog = create<{ queue: DialogRequest[] }>(() => ({ queue: [] }));

/** Cross-platform dialog (Alert does not support buttons in the browser). Resolves with the chosen button's value. */
let nextId = 1;
export function showDialog(opts: Omit<DialogRequest, 'resolve' | 'id'>): Promise<{ button: string; text: string }> {
  return new Promise((resolve) => useDialog.setState((s) => ({ queue: [...s.queue, { ...opts, id: nextId++, resolve }] })));
}

export async function confirm(title: string, message: string, confirmLabel: string, destructive = true): Promise<boolean> {
  const r = await showDialog({
    title,
    message,
    buttons: [
      { label: t('common.cancel'), value: 'cancel', kind: 'secondary' },
      { label: confirmLabel, value: 'ok', kind: destructive ? 'danger' : 'primary' },
    ],
  });
  return r.button === 'ok';
}

export async function notify(title: string, message?: string): Promise<void> {
  await showDialog({ title, message, buttons: [{ label: t('common.ok'), value: 'ok' }] });
}

export async function prompt(title: string, label: string, initial = ''): Promise<string | null> {
  const r = await showDialog({
    title,
    input: { label, initial },
    buttons: [
      { label: t('common.cancel'), value: 'cancel', kind: 'secondary' },
      { label: t('common.save'), value: 'ok', kind: 'primary' },
    ],
  });
  return r.button === 'ok' ? r.text : null;
}

export function DialogHost() {
  const current = useDialog((s) => s.queue[0]);
  return current ? <DialogBox key={current.id} current={current} /> : null;
}

function DialogBox({ current }: { current: DialogRequest }) {
  const th = useTheme();
  const [text, setText] = useState(current.input?.initial ?? '');
  const close = (button: string) => {
    useDialog.setState((s) => ({ queue: s.queue.slice(1) }));
    current.resolve({ button, text });
  };
  const cancelValue = current.buttons.find((b) => b.value === 'cancel')?.value ?? current.buttons[0].value;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => close(cancelValue)}>
      <Pressable style={styles.backdrop} onPress={() => close(cancelValue)} accessibilityLabel={t('common.close')}>
        <Pressable
          accessibilityViewIsModal
          accessibilityRole="alert"
          style={[styles.box, { backgroundColor: th.card, borderColor: th.border }]}
          onPress={() => {}}
        >
          <Text accessibilityRole="header" style={[styles.title, { color: th.text }]}>
            {current.title}
          </Text>
          {current.message ? <Text style={{ color: th.text, fontSize: 16, lineHeight: 22 }}>{current.message}</Text> : null}
          {current.input ? (
            <Field
              label={current.input.label}
              value={text}
              onChangeText={setText}
              autoFocus
              placeholder={current.input.placeholder}
              onSubmitEditing={() => close('ok')}
            />
          ) : null}
          <View style={styles.buttons}>
            {current.buttons.map((b) => (
              <Button key={b.value} title={b.label} kind={b.kind ?? 'primary'} onPress={() => close(b.value)} style={{ flexGrow: 1 }} />
            ))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: space.lg },
  box: { width: '100%', maxWidth: 440, borderRadius: 16, padding: space.xl, gap: space.md, borderWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 20, fontWeight: '700' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
});
