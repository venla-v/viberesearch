import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewProps,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { TOUCH, useTheme } from './theme';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function Screen({ children, contentContainerStyle, ...rest }: ScrollViewProps & { children: React.ReactNode }) {
  const th = useTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: th.bg }}
      contentContainerStyle={[styles.screen, contentContainerStyle]}
      keyboardShouldPersistTaps="handled"
      {...rest}
    >
      <View style={styles.maxWidth}>{children}</View>
    </ScrollView>
  );
}

export function Card({ children, style, highlight }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; highlight?: boolean }) {
  const th = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: highlight ? th.highlight : th.card, borderColor: th.border }, style]}>
      {children}
    </View>
  );
}

export function H1({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const th = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.h1, { color: th.text }, style]}>
      {children}
    </Text>
  );
}

export function H2({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const th = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.h2, { color: th.text }, style]}>
      {children}
    </Text>
  );
}

export function P({ children, muted, style, ...rest }: React.ComponentProps<typeof Text> & { muted?: boolean }) {
  const th = useTheme();
  return (
    <Text style={[styles.p, { color: muted ? th.textMuted : th.text }, style]} {...rest}>
      {children}
    </Text>
  );
}

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  style,
  accessibilityLabel,
  accessibilityHint,
  compact,
  testID,
}: {
  label: string;
  onPress: () => void;
  variant?: Variant;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  compact?: boolean;
  testID?: string;
}) {
  const th = useTheme();
  const colors: Record<Variant, { bg: string; fg: string; border: string }> = {
    primary: { bg: th.primary, fg: th.onPrimary, border: th.primary },
    success: { bg: th.success, fg: th.onSuccess, border: th.success },
    danger: { bg: th.danger, fg: th.onDanger, border: th.danger },
    secondary: { bg: th.card, fg: th.primary, border: th.border },
    ghost: { bg: 'transparent', fg: th.primary, border: 'transparent' },
  };
  const c = colors[variant];
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!(disabled || loading) }}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        { backgroundColor: c.bg, borderColor: c.border, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={c.fg} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={20} color={c.fg} style={{ marginRight: 8 }} />}
          <Text style={[styles.buttonText, { color: c.fg }]} numberOfLines={2}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  color,
  size = 24,
  disabled,
  style,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  size?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const th = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={4}
      style={({ pressed }) => [styles.iconButton, { opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }, style]}
    >
      <Ionicons name={icon} size={size} color={color ?? th.text} />
    </Pressable>
  );
}

export function Field({ label, hint, error, style, ...rest }: TextInputProps & { label: string; hint?: string; error?: string | null }) {
  {
    const th = useTheme();
    return (
      <View style={{ marginBottom: 12 }}>
        <Text style={[styles.label, { color: th.text }]}>{label}</Text>
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={hint}
          placeholderTextColor={th.textMuted}
          style={[
            styles.input,
            { color: th.text, backgroundColor: th.inputBg, borderColor: error ? th.danger : th.border },
            style,
          ]}
          {...rest}
        />
        {hint && !error ? <Text style={[styles.hint, { color: th.textMuted }]}>{hint}</Text> : null}
        {error ? <ErrorText>{error}</ErrorText> : null}
      </View>
    );
  }
}

export function ErrorText({ children }: { children: React.ReactNode }) {
  const th = useTheme();
  return (
    <View style={styles.row} accessibilityLiveRegion="polite" accessibilityRole="alert">
      <Ionicons name="alert-circle" size={18} color={th.danger} style={{ marginRight: 6 }} />
      <Text style={[styles.hint, { color: th.danger, flex: 1 }]}>{children}</Text>
    </View>
  );
}

export function Notice({ children, icon = 'information-circle-outline' }: { children: React.ReactNode; icon?: IconName }) {
  const th = useTheme();
  return (
    <View style={[styles.row, { alignItems: 'flex-start', marginVertical: 6 }]} accessibilityLiveRegion="polite">
      <Ionicons name={icon} size={20} color={th.textMuted} style={{ marginRight: 8, marginTop: 1 }} />
      <Text style={[styles.p, { color: th.textMuted, flex: 1 }]}>{children}</Text>
    </View>
  );
}

/** Segmented control: a row of mutually exclusive options. */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const th = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.segmented, { borderColor: th.border }]}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected, checked: selected }}
            accessibilityLabel={o.label}
            style={[styles.segment, { backgroundColor: selected ? th.primary : th.card }]}
          >
            <Text style={[styles.segmentText, { color: selected ? th.onPrimary : th.text, fontWeight: selected ? '700' : '500' }]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  const th = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={label}
      style={[
        styles.chip,
        { backgroundColor: selected ? th.primary : th.card, borderColor: selected ? th.primary : th.border },
      ]}
    >
      {selected && <Ionicons name="checkmark" size={16} color={th.onPrimary} style={{ marginRight: 4 }} />}
      <Text style={{ color: selected ? th.onPrimary : th.text, fontSize: 15, fontWeight: selected ? '700' : '500' }}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ label, icon }: { label: string; icon?: IconName }) {
  const th = useTheme();
  return (
    <View style={[styles.badge, { borderColor: th.text }]}>
      {icon && <Ionicons name={icon} size={14} color={th.text} style={{ marginRight: 4 }} />}
      <Text style={{ color: th.text, fontSize: 12, fontWeight: '800', letterSpacing: 0.5 }}>{label}</Text>
    </View>
  );
}

export function Row({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Divider() {
  const th = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: th.border, marginVertical: 8 }} />;
}

/** Tappable list row with chevron. */
export function ListItem({
  title,
  subtitle,
  onPress,
  right,
  accessibilityLabel,
}: {
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: React.ReactNode;
  accessibilityLabel?: string;
}) {
  const th = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel ?? [title, subtitle].filter(Boolean).join(', ')}
      style={({ pressed }) => [styles.listItem, { borderColor: th.border, opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={{ flex: 1 }}>
        <Text style={[styles.listTitle, { color: th.text }]}>{title}</Text>
        {subtitle ? <Text style={[styles.hint, { color: th.textMuted }]}>{subtitle}</Text> : null}
      </View>
      {right}
      {onPress && <Ionicons name="chevron-forward" size={20} color={th.textMuted} />}
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  screen: { padding: 16, paddingBottom: 48, alignItems: 'center' },
  maxWidth: { width: '100%', maxWidth: 720 },
  card: { borderRadius: 14, borderWidth: 1, padding: 16, marginBottom: 14 },
  h1: { fontSize: 26, fontWeight: '800', marginBottom: 12 },
  h2: { fontSize: 19, fontWeight: '700', marginBottom: 10 },
  p: { fontSize: 16, lineHeight: 22 },
  button: {
    minHeight: TOUCH + 4,
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 18,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 5,
  },
  buttonCompact: { minHeight: TOUCH, paddingHorizontal: 12, paddingVertical: 6 },
  buttonText: { fontSize: 17, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  iconButton: { minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 15, fontWeight: '600', marginBottom: 6 },
  input: { minHeight: TOUCH + 2, borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 12, fontSize: 18 },
  hint: { fontSize: 14, marginTop: 4, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center' },
  segmented: { flexDirection: 'row', flexWrap: 'wrap', borderWidth: 1.5, borderRadius: 12, overflow: 'hidden', marginBottom: 12 },
  segment: { flexGrow: 1, minHeight: TOUCH - 4, minWidth: 64, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  segmentText: { fontSize: 15 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1.5,
    marginRight: 8,
    marginBottom: 8,
  },
  badge: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  listItem: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH + 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  listTitle: { fontSize: 17, fontWeight: '600' },
});
