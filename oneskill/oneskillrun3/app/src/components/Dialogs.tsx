/**
 * Cross-platform confirmation dialogs and toasts. React Native's Alert has no buttons on
 * web, so destructive actions use this modal everywhere (NFR-5).
 */
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { t } from '../i18n';
import { useTheme } from '../theme';
import { Button, Field } from './ui';

interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  destructive?: boolean;
  /** Ask for text (e.g. a password); the promise resolves with it, or null if cancelled. */
  input?: { label: string; secure?: boolean; initial?: string };
}

interface Ctx {
  confirm(o: ConfirmOptions): Promise<boolean>;
  prompt(o: ConfirmOptions & { input: NonNullable<ConfirmOptions['input']> }): Promise<string | null>;
  toast(message: string): void;
}

const DialogCtx = createContext<Ctx | null>(null);

export function useDialogs(): Ctx {
  const c = useContext(DialogCtx);
  if (!c) throw new Error('DialogProvider missing');
  return c;
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const th = useTheme();
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const [text, setText] = useState('');
  const resolver = useRef<((v: string | boolean | null) => void) | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const open = useCallback((o: ConfirmOptions) => {
    setText(o.input?.initial ?? '');
    setOpts(o);
    return new Promise<string | boolean | null>((res) => (resolver.current = res));
  }, []);

  const close = (v: string | boolean | null) => {
    setOpts(null);
    resolver.current?.(v);
    resolver.current = null;
  };

  const ctx: Ctx = {
    confirm: async (o) => (await open(o)) === true,
    prompt: async (o) => {
      const r = await open(o);
      return typeof r === 'string' ? r : null;
    },
    toast: (m) => {
      setToastMsg(m);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToastMsg(null), 3500);
    },
  };

  return (
    <DialogCtx.Provider value={ctx}>
      {children}
      <Modal visible={!!opts} transparent animationType="fade" onRequestClose={() => close(opts?.input ? null : false)}>
        <Pressable style={s.backdrop} onPress={() => close(opts?.input ? null : false)} accessibilityLabel={t('common.cancel')}>
          <Pressable
            style={[s.dialog, { backgroundColor: th.card, borderColor: th.border }]}
            onPress={() => undefined}
            accessibilityViewIsModal
            accessibilityRole="alert"
          >
            <Text style={[s.title, { color: th.text }]} accessibilityRole="header">
              {opts?.title}
            </Text>
            {opts?.message ? <Text style={[s.msg, { color: th.textMuted }]}>{opts.message}</Text> : null}
            {opts?.input ? (
              <Field
                label={opts.input.label}
                value={text}
                onChangeText={setText}
                secureTextEntry={opts.input.secure}
                autoFocus
                autoCapitalize="none"
                onSubmitEditing={() => close(text)}
              />
            ) : null}
            <View style={s.actions}>
              <Button title={t('common.cancel')} variant="secondary" onPress={() => close(opts?.input ? null : false)} style={{ flex: 1 }} />
              <Button
                title={opts?.confirmLabel ?? 'OK'}
                variant={opts?.destructive ? 'danger' : 'primary'}
                onPress={() => close(opts?.input ? text : true)}
                disabled={!!opts?.input && text.trim() === ''}
                style={{ flex: 1 }}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
      {toastMsg ? (
        <View pointerEvents="none" style={s.toastWrap}>
          <View style={[s.toast, { backgroundColor: th.text }]} accessibilityLiveRegion="polite" accessibilityRole="alert">
            <Text style={{ color: th.bg, fontSize: 15, fontWeight: '600' }}>{toastMsg}</Text>
          </View>
        </View>
      ) : null}
    </DialogCtx.Provider>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  dialog: { width: '100%', maxWidth: 420, borderRadius: 14, padding: 20, borderWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 19, fontWeight: '700', marginBottom: 8 },
  msg: { fontSize: 15, marginBottom: 16, lineHeight: 21 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  toastWrap: { position: 'absolute', left: 0, right: 0, bottom: 90, alignItems: 'center' },
  toast: { paddingHorizontal: 18, paddingVertical: 12, borderRadius: 24, maxWidth: '90%' },
});
