import type { ReactNode } from 'react';
import {
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';

import { MaxContentWidth, Spacing, TouchTarget, useTheme } from '@/constants/theme';

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const c = useTheme();
  const inner = <View style={styles.content}>{children}</View>;
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {scroll ? <ScrollView contentContainerStyle={{ paddingBottom: 48 }} keyboardShouldPersistTaps="handled">{inner}</ScrollView> : inner}
    </View>
  );
}

type TextKind = 'title' | 'heading' | 'body' | 'secondary' | 'label' | 'big';
export function T({ kind = 'body', style, children, ...rest }: { kind?: TextKind; style?: StyleProp<TextStyle>; children: ReactNode } & React.ComponentProps<typeof Text>) {
  const c = useTheme();
  return (
    <Text
      style={[styles[kind], { color: kind === 'secondary' || kind === 'label' ? c.textSecondary : c.text }, style]}
      accessibilityRole={kind === 'title' || kind === 'heading' ? 'header' : undefined}
      {...rest}>
      {children}
    </Text>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'danger' | 'ghost';
export function Button({ title, onPress, kind = 'secondary', disabled, style, small, accessibilityLabel }: {
  title: string; onPress: () => void; kind?: ButtonKind; disabled?: boolean; style?: StyleProp<ViewStyle>; small?: boolean; accessibilityLabel?: string;
}) {
  const c = useTheme();
  const bg = kind === 'primary' ? c.accent : kind === 'ghost' ? 'transparent' : c.surface;
  const fg = kind === 'primary' ? c.onAccent : kind === 'danger' ? c.danger : kind === 'ghost' ? c.accent : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 },
        kind === 'secondary' || kind === 'danger' ? { borderWidth: 1, borderColor: c.border } : null,
        style,
      ]}>
      <Text style={[styles.buttonText, small && { fontSize: 15 }, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Card({ children, style, onPress, accessibilityLabel }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accessibilityLabel?: string }) {
  const c = useTheme();
  const s = [styles.card, { backgroundColor: c.surface }, style];
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [s, pressed && { opacity: 0.8 }]}>
      {children}
    </Pressable>
  ) : (
    <View style={s}>{children}</View>
  );
}

export const Row = ({ children, style, gap = Spacing.two }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap, flexWrap: 'wrap' }, style]}>{children}</View>
);

export function Input({ style, ...props }: TextInputProps) {
  const c = useTheme();
  return (
    <TextInput
      placeholderTextColor={c.textSecondary}
      style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.background }, style]}
      {...props}
    />
  );
}

// Selectable pill; the selected state is announced and shown with a border, not colour alone.
export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, { borderColor: selected ? c.text : c.border, borderWidth: selected ? 2 : 1, backgroundColor: selected ? c.surface : 'transparent' }]}>
      <Text style={{ color: c.text, fontWeight: selected ? '700' : '500', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

// Small square icon-ish button with a text glyph and a spoken label.
export function IconButton({ glyph, label, onPress, disabled }: { glyph: string; label: string; onPress: () => void; disabled?: boolean }) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.icon, { borderColor: c.border, opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }]}>
      <Text style={{ color: c.text, fontSize: 18, fontWeight: '600' }}>{glyph}</Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({ options, value, onChange, label }: { options: readonly T[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <View accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
      {options.map((o) => <Chip key={o} label={o[0].toUpperCase() + o.slice(1)} selected={o === value} onPress={() => onChange(o)} />)}
    </View>
  );
}

export const Divider = () => {
  const c = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border, marginVertical: Spacing.two }} />;
};

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', padding: Spacing.four, gap: Spacing.four },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.4 },
  heading: { fontSize: 19, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 23 },
  secondary: { fontSize: 15, lineHeight: 21 },
  label: { fontSize: 13, fontWeight: '600' },
  big: { fontSize: 34, fontWeight: '700', fontVariant: ['tabular-nums'] },
  button: { minHeight: TouchTarget, paddingHorizontal: Spacing.four, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  buttonSmall: { minHeight: 40, paddingHorizontal: Spacing.three },
  buttonText: { fontSize: 17, fontWeight: '600' },
  card: { borderRadius: 14, padding: Spacing.four, gap: Spacing.two },
  input: { minHeight: TouchTarget, borderWidth: 1, borderRadius: 10, paddingHorizontal: Spacing.three, fontSize: 17 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center' },
  icon: { width: 44, height: 44, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
