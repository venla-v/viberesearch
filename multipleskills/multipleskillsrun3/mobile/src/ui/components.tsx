import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { useColors } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Screen({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      <View style={styles.inner}>{children}</View>
    </ScrollView>
  );
}

type TextVariant = 'title' | 'h2' | 'body' | 'muted' | 'small' | 'label';
export function T({ children, v = 'body', style, ...rest }: { children: ReactNode; v?: TextVariant; style?: StyleProp<TextStyle> } & ComponentProps<typeof Text>) {
  const c = useColors();
  return (
    <Text {...rest} accessibilityRole={v === 'title' || v === 'h2' ? 'header' : rest.accessibilityRole}
      style={[styles[v], { color: v === 'muted' || v === 'small' ? c.muted : c.text }, style]}>
      {children}
    </Text>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }, style]}>{children}</View>;
}

export const Row = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => (
  <View style={[styles.row, style]}>{children}</View>
);

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export function Button({ label, onPress, v = 'secondary', icon, disabled, a11yLabel, style, testID }: {
  label: string; onPress: () => void; v?: ButtonVariant; icon?: IconName; disabled?: boolean; a11yLabel?: string;
  style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const c = useColors();
  const bg = v === 'primary' ? c.primary : v === 'ghost' ? 'transparent' : c.chip;
  const fg = v === 'primary' ? c.onPrimary : v === 'danger' ? c.danger : v === 'ghost' ? c.primary : c.text;
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11yLabel ?? label}
      accessibilityState={{ disabled }} testID={testID}
      style={({ pressed }) => [styles.button, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.75 : 1 }, style]}>
      {icon && <Ionicons name={icon} size={20} color={fg} />}
      <Text style={[styles.buttonText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

/** Square icon-only button; always has a spoken label. */
export function IconButton({ icon, label, onPress, color, active, size = 44 }: {
  icon: IconName; label: string; onPress: () => void; color?: string; active?: boolean; size?: number;
}) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}
      accessibilityState={active === undefined ? undefined : { checked: active }}
      style={({ pressed }) => [styles.iconButton, { width: size, height: size, backgroundColor: active ? c.success : c.chip, opacity: pressed ? 0.7 : 1 }]}>
      <Ionicons name={icon} size={22} color={active ? c.card : color ?? c.text} />
    </Pressable>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }}
      style={[styles.chip, { backgroundColor: selected ? c.primary : c.chip }]}>
      {selected && <Ionicons name="checkmark" size={16} color={c.onPrimary} />}
      <Text style={[styles.chipText, { color: selected ? c.onPrimary : c.text }]}>{label}</Text>
    </Pressable>
  );
}

export function Chips<V extends string>({ options, value, onChange, label }: {
  options: { value: V; label: string }[]; value: V; onChange: (v: V) => void; label?: string;
}) {
  return (
    <View accessibilityLabel={label} style={styles.chips}>
      {options.map((o) => <Chip key={o.value} label={o.label} selected={o.value === value} onPress={() => onChange(o.value)} />)}
    </View>
  );
}

export function Input({ label, style, ...props }: { label: string } & ComponentProps<typeof TextInput>) {
  const c = useColors();
  return (
    <View style={[{ gap: 4 }, style]}>
      <T v="label">{label}</T>
      <TextInput accessibilityLabel={label} placeholderTextColor={c.muted} {...props}
        style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.card }]} />
    </View>
  );
}

/**
 * Numeric field that keeps the user's raw text while typing (so "62." is not wiped)
 * and reports a parsed number, or null when empty/invalid.
 */
export function NumberField({ value, onChange, label, decimals = true, width = 72 }: {
  value: string; onChange: (text: string) => void; label: string; decimals?: boolean; width?: number;
}) {
  const c = useColors();
  const [text, setText] = useState(value);
  const [prev, setPrev] = useState(value);
  if (value !== prev) {
    // External change (e.g. unit switch): adopt it unless it is just our own text reformatted.
    setPrev(value);
    if (text === '' || Number(text.replace(',', '.')) !== Number(value)) setText(value);
  }
  return (
    <TextInput
      accessibilityLabel={label}
      value={text}
      onChangeText={(s) => { setText(s); onChange(s); }}
      keyboardType={decimals ? 'decimal-pad' : 'number-pad'}
      inputMode={decimals ? 'decimal' : 'numeric'}
      selectTextOnFocus
      placeholder="–"
      placeholderTextColor={c.muted}
      style={[styles.number, { width, color: c.text, borderColor: c.border, backgroundColor: c.card }]}
    />
  );
}

const styles = StyleSheet.create({
  screen: { padding: 16, paddingBottom: 48, alignItems: 'center' },
  inner: { width: '100%', maxWidth: 720, gap: 16 },
  title: { fontSize: 28, fontWeight: '700' },
  h2: { fontSize: 20, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 22 },
  muted: { fontSize: 15, lineHeight: 21 },
  small: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 14, fontWeight: '600' },
  card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  button: { minHeight: 48, paddingHorizontal: 16, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  iconButton: { borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 4 },
  chipText: { fontSize: 15, fontWeight: '500' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  number: { minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, fontSize: 18, textAlign: 'center', fontWeight: '600' },
});
