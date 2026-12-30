import React, { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { useTheme } from './theme';
import { t } from './i18n';
import { parseNumber } from './core/units';

/** Cross-platform confirm for destructive actions (NFR-5); react-native-web has no Alert buttons. */
export function confirm(title: string, message: string, yesLabel: string, onYes: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onYes();
    return;
  }
  Alert.alert(title, message, [{ text: t.common.cancel, style: 'cancel' }, { text: yesLabel, style: 'destructive', onPress: onYes }]);
}

export function notify(message: string) {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert(message);
}

export function Screen({ title, children, right, onBack, scroll = true }: {
  title: string; children: React.ReactNode; right?: React.ReactNode; onBack?: () => void; scroll?: boolean;
}) {
  const c = useTheme();
  const body = <View style={styles.body}>{children}</View>;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={[styles.header, { borderColor: c.border, backgroundColor: c.card }]}>
        {onBack && <Btn label={`‹ ${t.common.back}`} kind="plain" onPress={onBack} />}
        <Text accessibilityRole="header" style={[styles.title, { color: c.text }]} numberOfLines={1}>{title}</Text>
        {right}
      </View>
      {scroll ? <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">{body}</ScrollView> : body}
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const c = useTheme();
  return <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }, style]}>{children}</View>;
}

type Kind = 'primary' | 'secondary' | 'danger' | 'plain';
export function Btn({ label, onPress, kind = 'secondary', a11y, small, disabled, style }: {
  label: string; onPress: () => void; kind?: Kind; a11y?: string; small?: boolean; disabled?: boolean; style?: ViewStyle;
}) {
  const c = useTheme();
  const bg = kind === 'primary' ? c.primary : kind === 'danger' ? c.danger : kind === 'secondary' ? c.input : 'transparent';
  const fg = kind === 'primary' ? c.onPrimary : kind === 'danger' ? '#fff' : kind === 'plain' ? c.primary : c.text;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={a11y ?? label} accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPress} hitSlop={4}
      style={({ pressed }) => [styles.btn, small && styles.btnSmall, { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
        kind === 'secondary' && { borderColor: c.border, borderWidth: 1 }, style]}>
      <Text style={[styles.btnText, small && { fontSize: 15 }, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function H2({ children }: { children: React.ReactNode }) {
  const c = useTheme();
  return <Text accessibilityRole="header" style={[styles.h2, { color: c.text }]}>{children}</Text>;
}

export function Muted({ children, style }: { children: React.ReactNode; style?: any }) {
  const c = useTheme();
  return <Text style={[{ color: c.muted, fontSize: 15, lineHeight: 21 }, style]}>{children}</Text>;
}

export function Body({ children, style }: { children: React.ReactNode; style?: any }) {
  const c = useTheme();
  return <Text style={[{ color: c.text, fontSize: 16, lineHeight: 22 }, style]}>{children}</Text>;
}

export function Field(props: TextInputProps & { label: string }) {
  const c = useTheme();
  return (
    <TextInput
      accessibilityLabel={props.label} placeholder={props.placeholder ?? props.label} placeholderTextColor={c.muted}
      {...props}
      style={[styles.input, { color: c.text, backgroundColor: c.input, borderColor: c.border }, props.style]}
    />
  );
}

/** Number input that keeps the typed text (e.g. "82.") while committing every valid value. */
export function NumberField({ value, onCommit, label, style }: { value: number; onCommit: (n: number) => void; label: string; style?: any }) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    if (parseNumber(text) !== value) setText(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <Field
      label={label} value={text} keyboardType="decimal-pad" selectTextOnFocus inputMode="decimal"
      onChangeText={s => {
        setText(s);
        const n = parseNumber(s);
        if (Number.isFinite(n) && n >= 0) onCommit(n);
      }}
      style={[{ textAlign: 'center', minWidth: 64 }, style]}
    />
  );
}

export function Chips<T extends string>({ options, value, onChange, label }: {
  options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string;
}) {
  const c = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={label} style={{ flexGrow: 0 }}
      contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
      {options.map(o => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="button"
            accessibilityState={{ selected: on }} accessibilityLabel={o.label}
            style={[styles.chip, { borderColor: on ? c.primary : c.border, backgroundColor: on ? c.primary : c.card }]}>
            {/* Selected state is also shown with a check mark, not colour alone (NFR-6). */}
            <Text style={{ color: on ? c.onPrimary : c.text, fontSize: 15, fontWeight: on ? '700' : '400' }}>{on ? '✓ ' : ''}{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export const Row = ({ children, style }: { children: React.ReactNode; style?: ViewStyle }) =>
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }, style]}>{children}</View>;

export const fmtDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtDateTime = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth, gap: 8 },
  title: { flex: 1, fontSize: 20, fontWeight: '700' },
  scroll: { paddingBottom: 48 },
  body: { padding: 12, gap: 12, width: '100%', maxWidth: 720, alignSelf: 'center' },
  card: { borderRadius: 12, padding: 14, gap: 10, borderWidth: StyleSheet.hairlineWidth },
  btn: { minHeight: 48, minWidth: 48, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  btnSmall: { minHeight: 44, minWidth: 44, paddingHorizontal: 10 },
  btnText: { fontSize: 17, fontWeight: '600' },
  h2: { fontSize: 18, fontWeight: '700' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 17 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, justifyContent: 'center' },
});
