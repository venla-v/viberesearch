// Cross-platform dialogs (confirm / choose / prompt) rendered in a Modal.
// Native Alert lacks prompts on Android and multi-button support on web, so
// one accessible implementation is used everywhere. Destructive actions always
// go through confirm() (NFR-5).

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { t } from '../i18n';
import { radius, spacing, useTheme } from '../theme/theme';
import { Button, Field, T, type ButtonVariant } from './ui';

export interface DialogButton<V> {
  label: string;
  value: V;
  variant?: ButtonVariant;
}

interface DialogRequest {
  title: string;
  message?: string;
  buttons: DialogButton<unknown>[];
  input?: { label: string; defaultValue?: string; keyboardType?: 'default' | 'email-address' | 'numeric' };
  resolve: (r: { value: unknown; text: string }) => void;
  cancelValue: unknown;
}

interface DialogApi {
  confirm(opts: { title: string; message?: string; confirmLabel?: string; destructive?: boolean }): Promise<boolean>;
  choose<V>(opts: { title: string; message?: string; buttons: DialogButton<V>[]; cancelValue: V }): Promise<V>;
  prompt(opts: {
    title: string;
    message?: string;
    label: string;
    defaultValue?: string;
    confirmLabel?: string;
    keyboardType?: 'default' | 'email-address' | 'numeric';
  }): Promise<string | null>;
  alert(opts: { title: string; message?: string }): Promise<void>;
}

const DialogContext = createContext<DialogApi | null>(null);

export function useDialog(): DialogApi {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error('useDialog outside DialogProvider');
  return ctx;
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<DialogRequest[]>([]);
  const current = queue[0];
  const [text, setText] = useState('');
  const textRef = useRef('');
  const c = useTheme();

  const open = useCallback((req: Omit<DialogRequest, 'resolve'>) => {
    return new Promise<{ value: unknown; text: string }>((resolve) => {
      textRef.current = req.input?.defaultValue ?? '';
      setText(textRef.current);
      setQueue((q) => [...q, { ...req, resolve }]);
    });
  }, []);

  const close = useCallback(
    (value: unknown) => {
      if (!current) return;
      current.resolve({ value, text: textRef.current });
      setQueue((q) => q.slice(1));
    },
    [current],
  );

  const apiValue = useMemo<DialogApi>(
    () => ({
      async confirm({ title, message, confirmLabel, destructive }) {
        const r = await open({
          title,
          message,
          cancelValue: false,
          buttons: [
            { label: t('common.cancel'), value: false, variant: 'secondary' },
            { label: confirmLabel ?? t('common.ok'), value: true, variant: destructive ? 'danger' : 'primary' },
          ],
        });
        return r.value === true;
      },
      async choose({ title, message, buttons, cancelValue }) {
        const r = await open({ title, message, buttons: buttons as DialogButton<unknown>[], cancelValue });
        return r.value as typeof cancelValue;
      },
      async prompt({ title, message, label, defaultValue, confirmLabel, keyboardType }) {
        const r = await open({
          title,
          message,
          input: { label, defaultValue, keyboardType },
          cancelValue: null,
          buttons: [
            { label: t('common.cancel'), value: null, variant: 'secondary' },
            { label: confirmLabel ?? t('common.save'), value: 'ok', variant: 'primary' },
          ],
        });
        return r.value === 'ok' ? r.text : null;
      },
      async alert({ title, message }) {
        await open({ title, message, cancelValue: null, buttons: [{ label: t('common.ok'), value: null }] });
      },
    }),
    [open],
  );

  return (
    <DialogContext.Provider value={apiValue}>
      {children}
      <Modal visible={!!current} transparent animationType="fade" onRequestClose={() => close(current?.cancelValue)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => close(current?.cancelValue)}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
          />
          {current ? (
            <View
              style={[styles.dialog, { backgroundColor: c.surface, borderColor: c.border }]}
              accessibilityViewIsModal
              accessibilityRole="alert"
            >
              <T variant="heading">{current.title}</T>
              {current.message ? <T>{current.message}</T> : null}
              {current.input ? (
                <Field
                  label={current.input.label}
                  value={text}
                  autoFocus
                  keyboardType={current.input.keyboardType}
                  autoCapitalize={current.input.keyboardType === 'email-address' ? 'none' : 'sentences'}
                  onChangeText={(v) => {
                    textRef.current = v;
                    setText(v);
                  }}
                  onSubmitEditing={() => close('ok')}
                />
              ) : null}
              <View style={current.buttons.length > 2 ? styles.buttonsColumn : styles.buttonsRow}>
                {current.buttons.map((b, i) => (
                  <Button
                    key={i}
                    label={b.label}
                    variant={b.variant ?? 'primary'}
                    onPress={() => close(b.value)}
                    style={current.buttons.length > 2 ? undefined : styles.flexButton}
                  />
                ))}
              </View>
            </View>
          ) : null}
        </KeyboardAvoidingView>
      </Modal>
    </DialogContext.Provider>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  dialog: {
    width: '100%',
    maxWidth: 440,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.xl,
    gap: spacing.md,
  },
  buttonsRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  buttonsColumn: { gap: spacing.sm, marginTop: spacing.sm },
  flexButton: { flex: 1 },
});
