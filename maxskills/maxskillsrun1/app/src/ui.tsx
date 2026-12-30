import React, { useEffect, useState } from 'react';
import {
  Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle,
} from 'react-native';
import { useTheme } from './theme';

/** Cross-platform confirmation (NFR-5). RN's Alert has no buttons on web, so use window.confirm there. */
export function confirm(title: string, message: string, okLabel: string, onOk: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onOk();
    return;
  }
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: okLabel, style: 'destructive', onPress: onOk }]);
}
export function notify(title: string, message = '') {
  if (Platform.OS === 'web') window.alert(message ? `${title}\n\n${message}` : title);
  else Alert.alert(title, message);
}

export function Screen({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      <View style={styles.inner}>{children}</View>
    </ScrollView>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  return <View style={[styles.card, { backgroundColor: t.card, borderColor: t.border }, style]}>{children}</View>;
}

export function H1({ children }: { children: React.ReactNode }) {
  return <Txt style={styles.h1} role="header" level={1}>{children}</Txt>;
}
export function H2({ children }: { children: React.ReactNode }) {
  return <Txt style={styles.h2} role="header" level={2}>{children}</Txt>;
}

export function Txt({ children, muted, style, role, level }: { children: React.ReactNode; muted?: boolean; style?: object; role?: 'header'; level?: number }) {
  const t = useTheme();
  return <Text role={role ? "heading" : undefined} aria-level={level} style={[{ color: muted ? t.muted : t.text, fontSize: 16 }, style]}>{children}</Text>;
}

type BtnProps = {
  label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  small?: boolean; a11y?: string; disabled?: boolean; style?: ViewStyle; selected?: boolean;
};
export function Button({ label, onPress, variant = 'secondary', small, a11y, disabled, style, selected }: BtnProps) {
  const t = useTheme();
  const bg = { primary: t.primary, secondary: t.card, danger: t.card, ghost: 'transparent' }[variant];
  const fg = { primary: t.primaryText, secondary: t.text, danger: t.danger, ghost: t.primary }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      aria-disabled={disabled}
      aria-selected={selected}
      style={({ pressed }) => [
        styles.btn,
        small && styles.btnSmall,
        { backgroundColor: selected ? t.primary : bg, borderColor: variant === 'ghost' ? 'transparent' : selected ? t.primary : variant === 'danger' ? t.danger : t.border },
        (pressed || disabled) && { opacity: 0.55 },
        style,
      ]}
    >
      <Text style={{ color: selected ? t.primaryText : fg, fontSize: small ? 15 : 17, fontWeight: '600', textAlign: 'center' }}>{label}</Text>
    </Pressable>
  );
}

export function Row({ children, style, wrap }: { children: React.ReactNode; style?: ViewStyle; wrap?: boolean }) {
  return <View style={[styles.row, wrap && { flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: 12 }}>
      <Txt muted style={{ fontSize: 14, marginBottom: 4 }}>{label}</Txt>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={t.muted}
        {...props}
        style={[styles.input, { color: t.text, backgroundColor: t.input, borderColor: t.border }, props.style]}
      />
    </View>
  );
}

/** Numeric input that keeps the typed text (so "102." survives) and reports parsed numbers. */
export function NumberInput({ value, onChange, label, width = 84 }: { value: number; onChange: (n: number) => void; label: string; width?: number }) {
  const t = useTheme();
  const [text, setText] = useState(fmtNum(value));
  useEffect(() => {
    if (parseNum(text) !== value) setText(fmtNum(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <TextInput
      accessibilityLabel={label}
      value={text}
      inputMode="decimal"
      keyboardType="decimal-pad"
      selectTextOnFocus
      onChangeText={(s) => {
        setText(s);
        const n = parseNum(s);
        if (!Number.isNaN(n)) onChange(n);
      }}
      style={[styles.input, styles.num, { width, color: t.text, backgroundColor: t.input, borderColor: t.border }]}
    />
  );
}
const fmtNum = (n: number) => (n ? String(n) : '');
const parseNum = (s: string) => (s.trim() === '' ? 0 : Number(s.replace(',', '.')));

const styles = StyleSheet.create({
  screen: { padding: 16, paddingBottom: 48, alignItems: 'center' },
  inner: { width: '100%', maxWidth: 720 },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 12 },
  h1: { fontSize: 26, fontWeight: '700', marginBottom: 12 },
  h2: { fontSize: 19, fontWeight: '700', marginBottom: 8 },
  btn: { minHeight: 48, paddingHorizontal: 16, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  btnSmall: { minHeight: 44, minWidth: 44, paddingHorizontal: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 17 },
  num: { textAlign: 'center', paddingHorizontal: 4 },
});
