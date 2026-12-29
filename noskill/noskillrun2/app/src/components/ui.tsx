import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { StyleProp, TextInputProps, TextStyle, ViewStyle } from 'react-native';
import { space, TOUCH, useTheme } from '../theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Screen({ children, scroll = true, contentStyle }: { children: ReactNode; scroll?: boolean; contentStyle?: StyleProp<ViewStyle> }) {
  const th = useTheme();
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: th.bg }, contentStyle]}>{children}</View>;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: th.bg }}
      contentContainerStyle={[styles.screen, contentStyle]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.inner}>{children}</View>
    </ScrollView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const th = useTheme();
  return <View style={[styles.card, { backgroundColor: th.card, borderColor: th.border }, style]}>{children}</View>;
}

type TextProps = { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number };

export function H1({ children, style }: TextProps) {
  const th = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.h1, { color: th.text }, style]}>
      {children}
    </Text>
  );
}

export function H2({ children, style }: TextProps) {
  const th = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.h2, { color: th.text }, style]}>
      {children}
    </Text>
  );
}

export function Body({ children, style, numberOfLines }: TextProps) {
  const th = useTheme();
  return (
    <Text numberOfLines={numberOfLines} style={[styles.body, { color: th.text }, style]}>
      {children}
    </Text>
  );
}

export function Muted({ children, style, numberOfLines }: TextProps) {
  const th = useTheme();
  return (
    <Text numberOfLines={numberOfLines} style={[styles.muted, { color: th.muted }, style]}>
      {children}
    </Text>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';

export function Button({
  title, onPress, kind = 'primary', icon, disabled, loading, style, accessibilityLabel, small, testID,
}: {
  title: string; onPress: () => void; kind?: ButtonKind; icon?: IconName; disabled?: boolean; loading?: boolean;
  style?: StyleProp<ViewStyle>; accessibilityLabel?: string; small?: boolean; testID?: string;
}) {
  const th = useTheme();
  const bg = { primary: th.primary, secondary: th.cardAlt, danger: th.danger, ghost: 'transparent', success: th.success }[kind];
  const fg = { primary: th.onPrimary, secondary: th.text, danger: th.dark ? '#0D1015' : '#FFFFFF', ghost: th.primary, success: th.onSuccess }[kind];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!disabled || !!loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        kind === 'ghost' && { borderWidth: 0 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={20} color={fg} /> : null}
      <Text style={[styles.buttonText, small && { fontSize: 15 }, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({
  icon, onPress, label, color, size = 22, disabled, style, testID,
}: {
  icon: IconName; onPress: () => void; label: string; color?: string; size?: number; disabled?: boolean; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const th = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      style={({ pressed }) => [styles.iconButton, { opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }, style]}
    >
      <Ionicons name={icon} size={size} color={color ?? th.text} />
    </Pressable>
  );
}

export function Chip({ label, selected, onPress, accessibilityLabel }: { label: string; selected?: boolean; onPress: () => void; accessibilityLabel?: string }) {
  const th = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[styles.chip, { backgroundColor: selected ? th.primary : th.cardAlt, borderColor: selected ? th.primary : th.border }]}
    >
      {selected ? <Ionicons name="checkmark" size={16} color={th.onPrimary} /> : null}
      <Text style={{ color: selected ? th.onPrimary : th.text, fontWeight: '600', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.wrapRow}>
      {options.map((o) => (
        <Chip key={o.value} label={o.label} selected={o.value === value} onPress={() => onChange(o.value)} />
      ))}
    </View>
  );
}

export function Field({ label, error, style, ...props }: TextInputProps & { label?: string; error?: string | null }) {
  const th = useTheme();
  return (
    <View style={{ gap: 4 }}>
      {label ? <Text style={[styles.label, { color: th.muted }]}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={th.muted}
        accessibilityLabel={props.accessibilityLabel ?? label}
        style={[styles.input, { color: th.text, backgroundColor: th.inputBg, borderColor: error ? th.danger : th.border }, style]}
        {...props}
      />
      {error ? (
        <Text accessibilityLiveRegion="polite" style={{ color: th.danger, fontSize: 14 }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function Row({ children, style, gap = space.sm }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Banner({ children, kind = 'info', icon }: { children: ReactNode; kind?: 'info' | 'success' | 'error' | 'warning'; icon?: IconName }) {
  const th = useTheme();
  const color = { info: th.primary, success: th.success, error: th.danger, warning: th.warning }[kind];
  const defaultIcon: IconName = { info: 'information-circle', success: 'checkmark-circle', error: 'alert-circle', warning: 'warning' }[kind] as IconName;
  return (
    <View accessibilityLiveRegion="polite" style={[styles.banner, { borderColor: color, backgroundColor: th.card }]}>
      <Ionicons name={icon ?? defaultIcon} size={20} color={color} />
      <Text style={{ color: th.text, flex: 1, fontSize: 15 }}>{children}</Text>
    </View>
  );
}

export function ListItem({
  title, subtitle, onPress, right, icon, accessibilityLabel,
}: { title: string; subtitle?: string; onPress?: () => void; right?: ReactNode; icon?: IconName; accessibilityLabel?: string }) {
  const th = useTheme();
  const content = (
    <>
      {icon ? <Ionicons name={icon} size={22} color={th.muted} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={[styles.body, { color: th.text, fontWeight: '600' }]}>{title}</Text>
        {subtitle ? <Text style={[styles.muted, { color: th.muted }]}>{subtitle}</Text> : null}
      </View>
      {right}
      {onPress && !right ? <Ionicons name="chevron-forward" size={20} color={th.muted} /> : null}
    </>
  );
  if (!onPress) return <View style={[styles.listItem, { borderColor: th.border }]}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}, ${subtitle}` : title)}
      onPress={onPress}
      style={({ pressed }) => [styles.listItem, { borderColor: th.border, opacity: pressed ? 0.7 : 1 }]}
    >
      {content}
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  screen: { padding: space.lg, paddingBottom: 64, alignItems: 'center' },
  inner: { width: '100%', maxWidth: 720, gap: space.lg },
  card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, gap: space.md },
  h1: { fontSize: 26, fontWeight: '700' },
  h2: { fontSize: 19, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 22 },
  muted: { fontSize: 14, lineHeight: 20 },
  label: { fontSize: 14, fontWeight: '600' },
  button: {
    minHeight: TOUCH, borderRadius: 12, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: space.sm,
  },
  buttonSmall: { minHeight: 40, paddingHorizontal: space.md },
  buttonText: { fontSize: 17, fontWeight: '700' },
  iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  chip: {
    minHeight: 40, borderRadius: 20, paddingHorizontal: 14, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 4,
  },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  input: { minHeight: TOUCH, borderWidth: 1, borderRadius: 10, paddingHorizontal: space.md, fontSize: 17 },
  banner: { flexDirection: 'row', gap: space.sm, alignItems: 'center', borderWidth: 1.5, borderRadius: 12, padding: space.md },
  listItem: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
});
