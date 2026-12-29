import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { MIN_TOUCH, useTheme } from '@/theme';

/** Shared building blocks. Sizes favour one-handed use (≥ 48 px targets, NFR-2). */

export function Screen({ children, scroll = true, style }: { children: React.ReactNode; scroll?: boolean; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: t.bg }, style]}>{children}</View>;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={[styles.screen, style]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.inner}>{children}</View>
    </ScrollView>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return <View style={[styles.card, { backgroundColor: t.card, borderColor: t.border }, style]}>{children}</View>;
}

type TextKind = 'title' | 'heading' | 'body' | 'muted' | 'small' | 'label';
export function T({ kind = 'body', style, children, ...rest }: { kind?: TextKind; style?: StyleProp<TextStyle>; children: React.ReactNode } & React.ComponentProps<typeof Text>) {
  const t = useTheme();
  const base: TextStyle =
    kind === 'title'
      ? { fontSize: 26, fontWeight: '700', color: t.text }
      : kind === 'heading'
        ? { fontSize: 19, fontWeight: '700', color: t.text }
        : kind === 'muted'
          ? { fontSize: 15, color: t.muted }
          : kind === 'small'
            ? { fontSize: 13, color: t.muted }
            : kind === 'label'
              ? { fontSize: 14, fontWeight: '600', color: t.muted }
              : { fontSize: 16, color: t.text };
  return (
    <Text
      style={[base, style]}
      accessibilityRole={kind === 'title' || kind === 'heading' ? 'header' : undefined}
      maxFontSizeMultiplier={2}
      {...rest}
    >
      {children}
    </Text>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  style,
  accessibilityLabel,
  compact,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  compact?: boolean;
}) {
  const t = useTheme();
  const bg = variant === 'primary' ? t.primary : variant === 'danger' ? t.danger : variant === 'secondary' ? t.cardAlt : 'transparent';
  const fg = variant === 'primary' ? t.onPrimary : variant === 'danger' ? t.onDanger : variant === 'ghost' ? t.primary : t.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        { backgroundColor: bg, borderColor: variant === 'secondary' ? t.border : 'transparent', opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={20} color={fg} /> : null}
      <Text style={[styles.buttonText, { color: fg }]} maxFontSizeMultiplier={1.6}>
        {title}
      </Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  color,
  size = 22,
  disabled,
  style,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
  label: string;
  color?: string;
  size?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [styles.iconButton, { opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }, style]}
    >
      <Ionicons name={icon} size={size} color={color ?? t.text} />
    </Pressable>
  );
}

export function Field({ label, style, ...props }: TextInputProps & { label?: string; style?: StyleProp<TextStyle> }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {label ? <T kind="label">{label}</T> : null}
      <TextInput
        placeholderTextColor={t.muted}
        accessibilityLabel={label ?? props.placeholder}
        style={[styles.input, { backgroundColor: t.input, borderColor: t.border, color: t.text }, style]}
        maxFontSizeMultiplier={1.6}
        {...props}
      />
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={[
        styles.chip,
        { borderColor: selected ? t.primary : t.border, backgroundColor: selected ? t.primary : t.card },
      ]}
    >
      {selected ? <Ionicons name="checkmark" size={16} color={t.onPrimary} /> : null}
      <Text style={{ color: selected ? t.onPrimary : t.text, fontSize: 15, fontWeight: '600' }} maxFontSizeMultiplier={1.5}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
      {children}
    </ScrollView>
  );
}

export function Segmented<V extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
  label: string;
}) {
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.segmented, { borderColor: t.border, backgroundColor: t.cardAlt }]}>
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: sel }}
            accessibilityLabel={o.label}
            style={[styles.segment, sel && { backgroundColor: t.primary }]}
          >
            <Text style={{ color: sel ? t.onPrimary : t.text, fontWeight: '600', fontSize: 14 }} maxFontSizeMultiplier={1.4} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ListRow({
  title,
  subtitle,
  onPress,
  right,
  accessibilityLabel,
}: {
  title: string;
  subtitle?: string;
  onPress?: PressableProps['onPress'];
  right?: React.ReactNode;
  accessibilityLabel?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}, ${subtitle}` : title)}
      style={({ pressed }) => [styles.listRow, { borderColor: t.border, opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontWeight: '600' }}>{title}</T>
        {subtitle ? <T kind="small">{subtitle}</T> : null}
      </View>
      {right}
      {onPress && !right ? <Ionicons name="chevron-forward" size={20} color={t.muted} /> : null}
    </Pressable>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <View style={{ padding: 20, alignItems: 'center' }}>
      <T kind="muted" style={{ textAlign: 'center' }}>
        {text}
      </T>
    </View>
  );
}

export function Banner({ text, tone = 'info' }: { text: string; tone?: 'info' | 'warning' | 'success' }) {
  const t = useTheme();
  const bg = tone === 'warning' ? t.warningBg : tone === 'success' ? t.successBg : t.cardAlt;
  const icon = tone === 'warning' ? 'alert-circle' : tone === 'success' ? 'checkmark-circle' : 'information-circle';
  return (
    <View style={[styles.banner, { backgroundColor: bg, borderColor: t.border }]} accessibilityRole="text">
      <Ionicons name={icon} size={20} color={t.text} />
      <T style={{ flex: 1 }}>{text}</T>
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { padding: 16, paddingBottom: 48 },
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 16 },
  card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 16, gap: 12 },
  button: {
    minHeight: MIN_TOUCH,
    borderRadius: 12,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
  },
  buttonCompact: { minHeight: 40, paddingHorizontal: 12 },
  buttonText: { fontSize: 16, fontWeight: '700' },
  iconButton: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: MIN_TOUCH, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 17 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  segmented: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, padding: 3 },
  segment: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 9, paddingHorizontal: 4 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  banner: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, alignItems: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
