import { type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { MIN_TOUCH, useTheme } from '../theme';

export function Screen({ children, scroll = true, style }: { children: ReactNode; scroll?: boolean; style?: StyleProp<ViewStyle> }) {
  const th = useTheme();
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: th.bg }, style]}>{children}</View>;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: th.bg }}
      contentContainerStyle={[styles.screen, style]}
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

type TxtVariant = 'title' | 'h2' | 'h3' | 'body' | 'muted' | 'small' | 'label';
export function Txt({
  children,
  variant = 'body',
  style,
  ...rest
}: {
  children: ReactNode;
  variant?: TxtVariant;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  accessibilityRole?: 'header' | 'text' | 'alert';
  accessibilityLiveRegion?: 'polite' | 'assertive' | 'none';
}) {
  const th = useTheme();
  const color = variant === 'muted' || variant === 'small' || variant === 'label' ? th.textMuted : th.text;
  return (
    <Text
      style={[styles[variant], { color }, style]}
      accessibilityRole={variant === 'title' || variant === 'h2' ? 'header' : undefined}
      {...rest}
    >
      {children}
    </Text>
  );
}

type BtnVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';
export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  large,
  style,
  accessibilityLabel,
  icon,
  compact,
}: {
  title: string;
  onPress: () => void;
  variant?: BtnVariant;
  disabled?: boolean;
  large?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  icon?: ReactNode;
}) {
  const th = useTheme();
  const bg = {
    primary: th.primary,
    secondary: th.cardAlt,
    danger: th.danger,
    ghost: 'transparent',
    success: th.success,
  }[variant];
  const fg = {
    primary: th.onPrimary,
    secondary: th.text,
    danger: th.onDanger,
    ghost: th.primary,
    success: th.onSuccess,
  }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      aria-disabled={!!disabled}
      style={({ pressed }) => [
        styles.btn,
        compact && styles.btnCompact,
        large && styles.btnLarge,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        variant === 'ghost' && { borderWidth: 0 },
        style,
      ]}
    >
      {icon}
      <Text style={[styles.btnText, large && { fontSize: 18 }, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({
  label,
  onPress,
  children,
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [styles.iconBtn, { opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }, style]}
    >
      {children}
    </Pressable>
  );
}

export function Field({
  label,
  error,
  hint,
  style,
  inputStyle,
  ...props
}: TextInputProps & { label: string; error?: string | null; hint?: string; inputStyle?: StyleProp<TextStyle> }) {
  const th = useTheme();
  return (
    <View style={[{ marginBottom: 12 }, style]}>
      <Text style={[styles.label, { color: th.textMuted }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={th.textMuted}
        style={[
          styles.input,
          { color: th.text, borderColor: error ? th.danger : th.border, backgroundColor: th.card },
          inputStyle,
        ]}
        {...props}
      />
      {hint && !error ? <Text style={[styles.small, { color: th.textMuted }]}>{hint}</Text> : null}
      {error ? (
        <Text style={[styles.small, { color: th.danger }]} accessibilityLiveRegion="polite">
          ⚠ {error}
        </Text>
      ) : null}
    </View>
  );
}

export function Segmented<T extends string>({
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
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.segment}>
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            aria-checked={sel}
            aria-selected={sel}
            accessibilityLabel={o.label}
            style={[
              styles.segItem,
              { borderColor: sel ? th.primary : th.border, backgroundColor: sel ? th.primary : th.card },
            ]}
          >
            <Text style={{ color: sel ? th.onPrimary : th.text, fontWeight: sel ? '700' : '500', fontSize: 14 }}>
              {sel ? '● ' : ''}
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Banner({ children, tone = 'warning' }: { children: ReactNode; tone?: 'warning' | 'info' }) {
  const th = useTheme();
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        tone === 'warning' ? { backgroundColor: th.warningBg } : { backgroundColor: th.cardAlt },
      ]}
    >
      <Text style={{ color: tone === 'warning' ? th.warningText : th.text, fontSize: 15 }}>{children}</Text>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export const styles = StyleSheet.create({
  screen: { padding: 16, paddingBottom: 48, alignItems: 'center' },
  inner: { width: '100%', maxWidth: 720 },
  card: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: 14, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '800', marginBottom: 8 },
  h2: { fontSize: 20, fontWeight: '700', marginBottom: 6 },
  h3: { fontSize: 17, fontWeight: '700' },
  body: { fontSize: 16 },
  muted: { fontSize: 15 },
  small: { fontSize: 13, marginTop: 2 },
  label: { fontSize: 14, fontWeight: '600', marginBottom: 4 },
  btn: {
    minHeight: MIN_TOUCH,
    borderRadius: 10,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  btnCompact: { minHeight: 40, paddingHorizontal: 12 },
  btnLarge: { minHeight: 56 },
  btnText: { fontSize: 16, fontWeight: '700' },
  iconBtn: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  input: { borderWidth: 1, borderRadius: 10, minHeight: MIN_TOUCH, paddingHorizontal: 12, fontSize: 17 },
  segment: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  segItem: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 12, minHeight: 40, justifyContent: 'center' },
  banner: { borderRadius: 10, padding: 12, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
