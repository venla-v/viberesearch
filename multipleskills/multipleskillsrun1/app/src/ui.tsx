import React from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { useTheme } from './theme';
import { NavDepth, useNav } from './nav';

/** Asks before a destructive action. RN's Alert has no buttons on web, so use the browser dialog there. */
export function confirm(title: string, message: string, ok = 'Delete'): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: ok, style: 'destructive', onPress: () => resolve(true) },
    ]));
}
export function notify(title: string, message = '') {
  if (Platform.OS === 'web') window.alert(message ? `${title}\n\n${message}` : title);
  else Alert.alert(title, message);
}

export function Screen({ title, children, right, scroll = true }: { title: string; children: React.ReactNode; right?: React.ReactNode; scroll?: boolean }) {
  const t = useTheme();
  const nav = useNav();
  const depth = React.useContext(NavDepth);
  const body = <View style={s.body}>{children}</View>;
  return (
    <View style={[s.flex, { backgroundColor: t.bg }]}>
      <View style={[s.header, { borderColor: t.border, backgroundColor: t.card }]}>
        {depth > 0 && (
          <Pressable onPress={nav.pop} accessibilityRole="button" accessibilityLabel="Go back" style={s.back} hitSlop={8}>
            <Text style={[s.backText, { color: t.accent }]}>‹ Back</Text>
          </Pressable>
        )}
        <Text accessibilityRole="header" style={[s.title, { color: t.text }]} numberOfLines={1}>{title}</Text>
        {right}
      </View>
      {scroll ? <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">{body}</ScrollView> : body}
    </View>
  );
}

type BtnKind = 'primary' | 'secondary' | 'danger' | 'ghost';
export function Button({ title, onPress, kind = 'primary', label, style, disabled, small }: {
  title: string; onPress: () => void; kind?: BtnKind; label?: string; style?: ViewStyle; disabled?: boolean; small?: boolean;
}) {
  const t = useTheme();
  const bg = { primary: t.accent, secondary: t.field, danger: 'transparent', ghost: 'transparent' }[kind];
  const fg = { primary: t.accentText, secondary: t.text, danger: t.danger, ghost: t.accent }[kind];
  return (
    <Pressable
      onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label ?? title}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [s.btn, small && s.btnSmall, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 },
        kind === 'danger' && { borderWidth: 1.5, borderColor: t.danger }, style]}>
      <Text style={[s.btnText, small && { fontSize: 15 }, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  return <View style={[s.card, { backgroundColor: t.card, borderColor: t.border }, style]}>{children}</View>;
}

export function Txt({ children, muted, h, style, ...rest }: { children: React.ReactNode; muted?: boolean; h?: 1 | 2; style?: any } & React.ComponentProps<typeof Text>) {
  const t = useTheme();
  return (
    <Text {...rest} accessibilityRole={h ? 'header' : rest.accessibilityRole}
      style={[{ color: muted ? t.muted : t.text, fontSize: h === 1 ? 22 : h === 2 ? 18 : 16, fontWeight: h ? '700' : '400' }, style]}>
      {children}
    </Text>
  );
}

export function Field({ label, style, ...props }: TextInputProps & { label: string }) {
  const t = useTheme();
  return (
    <View style={[{ gap: 4 }, style as ViewStyle]}>
      <Text style={{ color: t.muted, fontSize: 14 }}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={t.muted}
        style={[s.input, { backgroundColor: t.field, color: t.text, borderColor: t.border }]} {...props} />
    </View>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[s.seg, { backgroundColor: t.field }]}>
      {options.map(([v, name]) => {
        const on = v === value;
        return (
          <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="radio" accessibilityState={{ selected: on }}
            style={[s.segItem, on && { backgroundColor: t.card, borderColor: t.accent, borderWidth: 1.5 }]}>
            <Text style={{ color: on ? t.text : t.muted, fontWeight: on ? '700' : '500', fontSize: 14 }}>{name}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export const Row = ({ children, style }: { children: React.ReactNode; style?: ViewStyle }) => <View style={[s.row, style]}>{children}</View>;

export const fmtDate = (t: number) => new Date(t).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const fmtDuration = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
};

export const s = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth, gap: 8 },
  back: { minHeight: 44, justifyContent: 'center', paddingRight: 4 },
  backText: { fontSize: 17, fontWeight: '600' },
  title: { flex: 1, fontSize: 20, fontWeight: '700' },
  scroll: { flexGrow: 1 },
  body: { padding: 16, gap: 12, width: '100%', maxWidth: 720, alignSelf: 'center' },
  btn: { minHeight: 48, borderRadius: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  btnSmall: { minHeight: 44, paddingHorizontal: 12 },
  btnText: { fontSize: 17, fontWeight: '700' },
  card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 8 },
  input: { minHeight: 48, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, fontSize: 17 },
  seg: { flexDirection: 'row', borderRadius: 10, padding: 3, gap: 3 },
  segItem: { flex: 1, minHeight: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
