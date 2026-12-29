import type { ReactNode } from 'react';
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
import { radius, spacing, TOUCH, useTheme } from '../theme/theme';
import { Icon, type IconName } from './Icon';

export function Screen({
  children,
  scroll = true,
  footer,
}: {
  children: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
}) {
  const c = useTheme();
  const content = <View style={styles.screenInner}>{children}</View>;
  return (
    <View style={[styles.flex, { backgroundColor: c.background }]}>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {content}
        </ScrollView>
      ) : (
        <View style={[styles.flex, styles.scrollContent]}>{content}</View>
      )}
      {footer ? (
        <View style={[styles.footer, { backgroundColor: c.surface, borderTopColor: c.border }]}>
          <View style={styles.screenInner}>{footer}</View>
        </View>
      ) : null}
    </View>
  );
}

type TextVariant = 'title' | 'heading' | 'body' | 'muted' | 'small' | 'label' | 'big';

export function T({
  children,
  variant = 'body',
  style,
  color,
  numberOfLines,
  accessibilityRole,
}: {
  children: ReactNode;
  variant?: TextVariant;
  style?: StyleProp<TextStyle>;
  color?: string;
  numberOfLines?: number;
  accessibilityRole?: 'header' | 'text' | 'alert' | 'summary' | 'timer';
}) {
  const c = useTheme();
  const muted = variant === 'muted' || variant === 'small' || variant === 'label';
  return (
    <Text
      style={[textStyles[variant], { color: color ?? (muted ? c.textMuted : c.text) }, style]}
      numberOfLines={numberOfLines}
      accessibilityRole={accessibilityRole ?? (variant === 'title' || variant === 'heading' ? 'header' : undefined)}
    >
      {children}
    </Text>
  );
}

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';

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
  variant?: ButtonVariant;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  compact?: boolean;
  testID?: string;
}) {
  const c = useTheme();
  const bg = {
    primary: c.primary,
    secondary: c.surfaceAlt,
    danger: c.danger,
    ghost: 'transparent',
    success: c.success,
  }[variant];
  const fg = {
    primary: c.onPrimary,
    secondary: c.text,
    danger: c.onDanger,
    ghost: c.primary,
    success: c.onSuccess,
  }[variant];
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        variant === 'secondary' && { borderWidth: 1, borderColor: c.border },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} color={fg} size={20} /> : null}
      <Text style={[styles.buttonText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  color,
  disabled,
  size = 22,
  style,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const c = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={4}
      style={({ pressed }) => [styles.iconButton, { opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }, style]}
    >
      <Icon name={icon} color={color ?? c.text} size={size} />
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useTheme();
  return <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }, style]}>{children}</View>;
}

export function Row({
  children,
  style,
  gap = spacing.sm,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  gap?: number;
}) {
  return <View style={[styles.row, { gap }, style]}>{children}</View>;
}

export function Spacer({ size = spacing.md }: { size?: number }) {
  return <View style={{ height: size }} />;
}

export function Field({
  label,
  error,
  hint,
  style,
  ...props
}: TextInputProps & { label: string; error?: string | null; hint?: string }) {
  const c = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[textStyles.label, { color: c.textMuted }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.textMuted}
        style={[
          styles.input,
          { color: c.text, backgroundColor: c.surface, borderColor: error ? c.danger : c.border },
          style,
        ]}
        {...props}
      />
      {hint && !error ? <Text style={[textStyles.small, { color: c.textMuted }]}>{hint}</Text> : null}
      {error ? (
        <Text
          style={[textStyles.small, { color: c.danger }]}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? c.primary : c.surface,
          borderColor: selected ? c.primary : c.border,
        },
      ]}
    >
      {selected ? <Icon name="check" size={14} color={c.onPrimary} /> : null}
      <Text style={[styles.chipText, { color: selected ? c.onPrimary : c.text }]}>{label}</Text>
    </Pressable>
  );
}

/** A horizontal, wrapping single-choice selector. */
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
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.wrap}>
      {options.map((o) => (
        <Chip key={o.value} label={o.label} selected={o.value === value} onPress={() => onChange(o.value)} />
      ))}
    </View>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const c = useTheme();
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      style={[styles.row, styles.toggleRow]}
    >
      <Text style={[textStyles.body, { color: c.text, flex: 1 }]}>{label}</Text>
      <View style={[styles.toggleTrack, { backgroundColor: value ? c.primary : c.surfaceAlt, borderColor: c.border }]}>
        <View
          style={[
            styles.toggleThumb,
            { backgroundColor: value ? c.onPrimary : c.textMuted, alignSelf: value ? 'flex-end' : 'flex-start' },
          ]}
        />
      </View>
      <Text style={[textStyles.small, { color: c.textMuted, width: 28 }]}>{value ? 'On' : 'Off'}</Text>
    </Pressable>
  );
}

export function ListItem({
  title,
  subtitle,
  onPress,
  right,
  accessibilityLabel,
  testID,
}: {
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: ReactNode;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const c = useTheme();
  const body = (
    <View style={styles.flex}>
      <Text style={[textStyles.body, { color: c.text, fontWeight: '600' }]}>{title}</Text>
      {subtitle ? <Text style={[textStyles.small, { color: c.textMuted }]}>{subtitle}</Text> : null}
    </View>
  );
  return (
    <View style={[styles.listItem, { borderColor: c.border, backgroundColor: c.surface }]}>
      {onPress ? (
        <Pressable
          testID={testID}
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}, ${subtitle}` : title)}
          style={({ pressed }) => [styles.row, styles.flex, styles.listItemPress, { opacity: pressed ? 0.7 : 1 }]}
        >
          {body}
          {!right ? <Icon name="chevron" color={c.textMuted} size={18} /> : null}
        </Pressable>
      ) : (
        <View style={[styles.row, styles.flex, styles.listItemPress]}>{body}</View>
      )}
      {right}
    </View>
  );
}

export function EmptyState({ text, action }: { text: string; action?: ReactNode }) {
  const c = useTheme();
  return (
    <View style={[styles.empty, { borderColor: c.border }]}>
      <Text style={[textStyles.body, { color: c.textMuted, textAlign: 'center' }]}>{text}</Text>
      {action}
    </View>
  );
}

export function Banner({ text, tone = 'info' }: { text: string; tone?: 'info' | 'warning' | 'success' }) {
  const c = useTheme();
  const bg = tone === 'warning' ? c.warningSoft : tone === 'success' ? c.successSoft : c.primarySoft;
  return (
    <View style={[styles.banner, { backgroundColor: bg }]} accessibilityRole="text">
      <Text style={[textStyles.small, { color: c.text }]}>{text}</Text>
    </View>
  );
}

export const textStyles = StyleSheet.create({
  big: { fontSize: 34, fontWeight: '700', fontVariant: ['tabular-nums'] },
  title: { fontSize: 26, fontWeight: '700' },
  heading: { fontSize: 19, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 22 },
  muted: { fontSize: 16, lineHeight: 22 },
  small: { fontSize: 14, lineHeight: 19 },
  label: { fontSize: 14, fontWeight: '600' },
});

export const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  screenInner: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: spacing.md },
  footer: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  button: {
    minHeight: TOUCH,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  buttonCompact: { paddingHorizontal: spacing.md },
  buttonText: { fontSize: 16, fontWeight: '700' },
  iconButton: { minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: spacing.lg, gap: spacing.sm },
  field: { gap: spacing.xs },
  input: {
    minHeight: TOUCH,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    fontSize: 17,
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  chipText: { fontSize: 15, fontWeight: '600' },
  toggleRow: { minHeight: TOUCH, gap: spacing.sm },
  toggleTrack: { width: 48, height: 28, borderRadius: 14, padding: 3, borderWidth: 1, justifyContent: 'center' },
  toggleThumb: { width: 20, height: 20, borderRadius: 10 },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingRight: spacing.xs,
  },
  listItemPress: { minHeight: 56, paddingVertical: spacing.sm, paddingLeft: spacing.lg, gap: spacing.sm },
  empty: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.md,
    alignItems: 'center',
  },
  banner: { borderRadius: radius.md, padding: spacing.md },
});
