import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator,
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
import { RADIUS, SPACE, TOUCH, useTheme } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

/** Scrollable page, centred with a max width so it also reads well in a desktop browser. */
export function Screen({
  children,
  scroll = true,
  footer,
}: {
  children: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
}) {
  const theme = useTheme();
  const inner = <View style={styles.inner}>{children}</View>;
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {inner}
        </ScrollView>
      ) : (
        <View style={[styles.scroll, { flex: 1 }]}>{inner}</View>
      )}
      {footer}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }, style]}>{children}</View>
  );
}

export function Heading({ children, level = 2 }: { children: ReactNode; level?: 1 | 2 | 3 }) {
  const theme = useTheme();
  const size = level === 1 ? 26 : level === 2 ? 20 : 17;
  return (
    <Text accessibilityRole="header" style={{ color: theme.text, fontSize: size, fontWeight: '700', marginBottom: 8 }}>
      {children}
    </Text>
  );
}

export function Body({ children, style, muted, numberOfLines }: { children: ReactNode; style?: StyleProp<TextStyle>; muted?: boolean; numberOfLines?: number }) {
  const theme = useTheme();
  return (
    <Text numberOfLines={numberOfLines} style={[{ color: muted ? theme.muted : theme.text, fontSize: 16, lineHeight: 22 }, style]}>
      {children}
    </Text>
  );
}

export function Small({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const theme = useTheme();
  return <Text style={[{ color: theme.muted, fontSize: 14, lineHeight: 19 }, style]}>{children}</Text>;
}

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  accessibilityLabel,
  accessibilityHint,
  style,
  compact,
  testID,
}: {
  label: string;
  onPress: () => void;
  variant?: Variant;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  const colors: Record<Variant, { bg: string; fg: string; border: string }> = {
    primary: { bg: theme.primary, fg: theme.onPrimary, border: theme.primary },
    success: { bg: theme.success, fg: theme.onSuccess, border: theme.success },
    danger: { bg: 'transparent', fg: theme.danger, border: theme.danger },
    secondary: { bg: theme.cardAlt, fg: theme.text, border: theme.border },
    ghost: { bg: 'transparent', fg: theme.primary, border: 'transparent' },
  };
  const c = colors[variant];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        { backgroundColor: c.bg, borderColor: c.border, opacity: disabled ? 0.5 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={c.fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={20} color={c.fg} style={{ marginRight: label ? 8 : 0 }} /> : null}
          {label ? <Text style={[styles.buttonText, { color: c.fg }]}>{label}</Text> : null}
        </>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  color,
  disabled,
  size = 22,
  testID,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  color?: string;
  disabled?: boolean;
  size?: number;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.iconButton, { opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={size} color={color ?? theme.text} />
    </Pressable>
  );
}

export function Field({
  label,
  hint,
  error,
  style,
  ...input
}: TextInputProps & { label: string; hint?: string; error?: string | null; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <View style={[{ marginBottom: 12 }, style]}>
      <Text style={{ color: theme.text, fontWeight: '600', marginBottom: 6, fontSize: 15 }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={hint}
        placeholderTextColor={theme.muted}
        {...input}
        style={[
          styles.input,
          { color: theme.text, backgroundColor: theme.card, borderColor: error ? theme.danger : theme.border },
        ]}
      />
      {hint && !error ? <Small style={{ marginTop: 4 }}>{hint}</Small> : null}
      {error ? (
        <Text accessibilityLiveRegion="polite" style={{ color: theme.danger, marginTop: 4, fontSize: 14 }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** Single-choice selector (time ranges, units…). Selection is shown by fill AND a check icon, not colour alone. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  wrap,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
  label: string;
  wrap?: boolean;
}) {
  const theme = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.segmented, wrap && { flexWrap: 'wrap' }]}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            style={[
              styles.chip,
              {
                backgroundColor: selected ? theme.primary : theme.card,
                borderColor: selected ? theme.primary : theme.border,
              },
            ]}
          >
            {selected ? <Ionicons name="checkmark" size={16} color={theme.onPrimary} style={{ marginRight: 4 }} /> : null}
            <Text style={{ color: selected ? theme.onPrimary : theme.text, fontWeight: '600', fontSize: 14 }}>{o.label}</Text>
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
  icon,
  accessibilityLabel,
  testID,
}: {
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: ReactNode;
  icon?: IconName;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const theme = useTheme();
  const content = (
    <>
      {icon ? <Ionicons name={icon} size={22} color={theme.primary} style={{ marginRight: 12 }} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600' }}>{title}</Text>
        {subtitle ? <Small>{subtitle}</Small> : null}
      </View>
      {right}
      {onPress && !right ? <Ionicons name="chevron-forward" size={20} color={theme.muted} /> : null}
    </>
  );
  if (!onPress) return <View style={[styles.row, { borderColor: theme.border }]}>{content}</View>;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}, ${subtitle}` : title)}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}
    >
      {content}
    </Pressable>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={[styles.stat, { backgroundColor: theme.card, borderColor: theme.border }]}
    >
      <Text style={{ color: theme.text, fontSize: 22, fontWeight: '700' }}>{value}</Text>
      <Small>{label}</Small>
    </View>
  );
}

export function Notice({ children, tone = 'info', icon }: { children: ReactNode; tone?: 'info' | 'warning' | 'error'; icon?: IconName }) {
  const theme = useTheme();
  const color = tone === 'error' ? theme.danger : tone === 'warning' ? theme.warning : theme.primary;
  const ic: IconName = icon ?? (tone === 'error' ? 'alert-circle' : tone === 'warning' ? 'warning' : 'information-circle');
  return (
    <View style={[styles.notice, { borderColor: color, backgroundColor: theme.card }]}>
      <Ionicons name={ic} size={20} color={color} style={{ marginRight: 8, marginTop: 1 }} />
      <View style={{ flex: 1 }}>{typeof children === 'string' ? <Body>{children}</Body> : children}</View>
    </View>
  );
}

export function Gap({ h = SPACE }: { h?: number }) {
  return <View style={{ height: h }} />;
}

const styles = StyleSheet.create({
  scroll: { padding: SPACE, paddingBottom: 120, alignItems: 'center' },
  inner: { width: '100%', maxWidth: 760 },
  card: { borderRadius: RADIUS, borderWidth: 1, padding: SPACE, marginBottom: SPACE },
  button: {
    minHeight: TOUCH,
    borderRadius: RADIUS,
    borderWidth: 1.5,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonCompact: { paddingHorizontal: 12 },
  buttonText: { fontSize: 16, fontWeight: '700' },
  iconButton: { minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: TOUCH, borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 12, fontSize: 17 },
  segmented: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  stat: { flexGrow: 1, flexBasis: 140, padding: 12, borderRadius: RADIUS, borderWidth: 1 },
  notice: { flexDirection: 'row', borderWidth: 1.5, borderRadius: RADIUS, padding: 12, marginBottom: SPACE },
});
