import { useEffect } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';
import { strings } from '../i18n';
import { TOUCH, useTheme } from './theme';

/** Snackbar with an optional Undo action (NFR-5). */
interface ToastState {
  message: string | null;
  undo?: () => void;
  id: number;
}

const useToast = create<ToastState>(() => ({ message: null, id: 0 }));

export function showToast(message: string, undo?: () => void) {
  useToast.setState((s) => ({ message, undo, id: s.id + 1 }));
  AccessibilityInfo.announceForAccessibility(message);
}

export function ToastHost() {
  const { message, undo, id } = useToast();
  const theme = useTheme();
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => {
      if (useToast.getState().id === id) useToast.setState({ message: null, undo: undefined });
    }, undo ? 6000 : 3000);
    return () => clearTimeout(timer);
  }, [id, message, undo]);
  if (!message) return null;
  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <View
        accessibilityLiveRegion="polite"
        style={[styles.toast, { backgroundColor: theme.dark ? '#E5E7EB' : '#1F2937' }]}
      >
        <Text style={[styles.text, { color: theme.dark ? '#111827' : '#F9FAFB' }]}>{message}</Text>
        {undo ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              undo();
              useToast.setState({ message: null, undo: undefined });
            }}
            style={styles.undo}
          >
            <Text style={[styles.undoText, { color: theme.dark ? '#1D4ED8' : '#93C5FD' }]}>{strings.common.undo}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 90, alignItems: 'center', paddingHorizontal: 16 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    paddingLeft: 16,
    paddingRight: 4,
    minHeight: TOUCH,
    maxWidth: 560,
    width: '100%',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
  },
  text: { flex: 1, fontSize: 15, paddingVertical: 12 },
  undo: { minHeight: TOUCH, minWidth: TOUCH, paddingHorizontal: 14, justifyContent: 'center' },
  undoText: { fontWeight: '700', fontSize: 15 },
});
