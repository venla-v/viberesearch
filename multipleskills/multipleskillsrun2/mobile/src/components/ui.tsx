import type { ReactNode } from 'react';
import {
  ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text as RNText, TextInput, View,
  type PressableProps, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '@/i18n';
import { radius, space, TOUCH, useTheme } from '@/theme';
import { Icon, type IconName } from './Icon';

type Variant = 'body' | 'title' | 'heading' | 'label' | 'muted' | 'small' | 'number';

const TEXT: Record<Variant, TextStyle> = {
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  heading: { fontSize: 19, fontWeight: '700' },
  body: { fontSize: 16 },
  label: { fontSize: 15, fontWeight: '600' },
  muted: { fontSize: 15 },
  small: { fontSize: 13 },
  number: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
};

export function Text({ variant = 'body', style, ...p }: TextProps & { variant?: Variant }) {
  const { c } = useTheme();
  const color = variant === 'muted' || variant === 'small' ? c.textMuted : c.text;
  return (
    <RNText
      {...p}
      role={variant === 'title' || variant === 'heading' ? 'heading' : p.role}
      style={[{ color }, TEXT[variant], style]}
    />
  );
}

export function Screen({ children, scroll = true, padded = true }: { children: ReactNode; scroll?: boolean; padded?: boolean }) {
  const { c } = useTheme();
  const inner = padded ? { padding: space.lg, gap: space.lg, paddingBottom: 48 } : undefined;
  return (
    <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: c.bg }}>
      {scroll ? (
        <ScrollView contentContainerStyle={[inner, styles.maxWidth]} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, inner, styles.maxWidth]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Card({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { c } = useTheme();
  return (
    <View testID={testID} style={[{ backgroundColor: c.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border }, style]}>
      {children}
    </View>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'danger' | 'ghost';

export function Button({
  title, onPress, kind = 'secondary', icon, disabled, loading, accessibilityLabel, style, testID,
}: {
  title: string; onPress?: () => void; kind?: ButtonKind; icon?: IconName; disabled?: boolean; loading?: boolean;
  accessibilityLabel?: string; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const { c } = useTheme();
  const colors = {
    primary: { bg: c.accent, fg: c.onAccent, border: c.accent },
    secondary: { bg: c.surface2, fg: c.text, border: c.border },
    danger: { bg: 'transparent', fg: c.danger, border: c.danger },
    ghost: { bg: 'transparent', fg: c.text, border: 'transparent' },
  }[kind];
  return (
    <Pressable
      testID={testID}
      role="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: colors.bg, borderColor: colors.border, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={colors.fg} /> : icon ? <Icon name={icon} color={colors.fg} size={20} /> : null}
      <RNText style={{ color: colors.fg, fontSize: 16, fontWeight: '700' }}>{title}</RNText>
    </Pressable>
  );
}

export function IconButton({
  icon, label, onPress, color, disabled, size = TOUCH, testID, selected,
}: { icon: IconName; label: string; onPress: () => void; color?: string; disabled?: boolean; size?: number; testID?: string; selected?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable
      testID={testID}
      role="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, ...(selected !== undefined ? { checked: selected } : {}) }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.iconButton, { width: size, height: size, opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }]}
    >
      <Icon name={icon} color={color ?? c.text} />
    </Pressable>
  );
}

export function Field({ label, hint, error, style, ...p }: TextInputProps & { label: string; hint?: string; error?: string | null }) {
    const { c } = useTheme();
    return (
      <View style={{ gap: space.xs }}>
        <Text variant="label">{label}</Text>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={c.textMuted}
          {...p}
          style={[styles.input, { color: c.text, backgroundColor: c.surface2, borderColor: error ? c.danger : c.border }, style]}
        />
        {error ? <Text variant="small" style={{ color: c.danger }} role="alert">{error}</Text> : hint ? <Text variant="small">{hint}</Text> : null}
      </View>
    );
}

export function Segmented<T extends string>({
  options, value, onChange, label,
}: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  const { c } = useTheme();
  return (
    <View role="radiogroup" accessibilityLabel={label} style={[styles.segmented, { backgroundColor: c.surface2, borderColor: c.border }]}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            role="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            style={[styles.segment, selected && { backgroundColor: c.surface, borderColor: c.text, borderWidth: 1.5 }]}
          >
            <RNText style={{ color: c.text, fontWeight: selected ? '800' : '500', fontSize: 14 }} numberOfLines={1}>{o.label}</RNText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Horizontally scrolling chips for a single choice (muscle group filter, exercise filter). */
export function Chips<T extends string>({
  options, value, onChange, label,
}: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  const { c } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={label} role="radiogroup" contentContainerStyle={{ gap: space.sm }}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            role="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(o.value)}
            style={[styles.chip, { borderColor: selected ? c.text : c.border, backgroundColor: selected ? c.text : c.surface }]}
          >
            <RNText style={{ color: selected ? c.bg : c.text, fontWeight: '600', fontSize: 14 }}>{o.label}</RNText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Row({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return <View testID={testID} style={[{ flexDirection: 'row', alignItems: 'center', gap: space.sm }, style]}>{children}</View>;
}

export function ListItem({
  title, subtitle, onPress, right, testID, accessibilityLabel,
}: { title: string; subtitle?: string; onPress?: () => void; right?: ReactNode; testID?: string; accessibilityLabel?: string } & Pick<PressableProps, 'onPress'>) {
  const { c } = useTheme();
  return (
    <Pressable
      testID={testID}
      role={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.listItem, { borderColor: c.border, opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="label">{title}</Text>
        {subtitle ? <Text variant="small">{subtitle}</Text> : null}
      </View>
      {right ?? (onPress ? <Icon name="right" color={c.textMuted} /> : null)}
    </Pressable>
  );
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warning' }) {
  const { c } = useTheme();
  return (
    <View role={tone === 'warning' ? 'alert' : undefined} style={[styles.notice, { backgroundColor: c.surface2, borderColor: tone === 'warning' ? c.danger : c.border }]}>
      <Icon name={tone === 'warning' ? 'warning' : 'info'} color={tone === 'warning' ? c.danger : c.textMuted} size={20} />
      <Text variant="small" style={{ flex: 1, color: c.text }}>{children}</Text>
    </View>
  );
}

/** Confirmation for destructive actions (NFR-5). Uses the browser dialog on web, Alert on native. */
export function confirm(title: string, body: string, confirmLabel: string = t('common.delete')): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${body}`));
  return new Promise((resolve) =>
    Alert.alert(title, body, [
      { text: t('common.cancel'), style: 'cancel', onPress: () => resolve(false) },
      { text: confirmLabel, style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }),
  );
}

export function notify(message: string, title = '') {
  if (Platform.OS === 'web') window.alert(title ? `${title}\n\n${message}` : message);
  else Alert.alert(title || message, title ? message : undefined);
}

const styles = StyleSheet.create({
  maxWidth: { width: '100%', maxWidth: 720, alignSelf: 'center' },
  button: {
    minHeight: TOUCH, borderRadius: radius.md, paddingHorizontal: space.lg, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: space.sm, borderWidth: 1.5,
  },
  iconButton: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  input: { minHeight: TOUCH, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: space.md, fontSize: 17 },
  segmented: { flexDirection: 'row', borderRadius: radius.md, padding: 3, borderWidth: 1 },
  segment: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, paddingHorizontal: 4, borderWidth: 1.5, borderColor: 'transparent' },
  chip: { minHeight: 40, paddingHorizontal: space.md, borderRadius: 999, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  listItem: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  notice: { flexDirection: 'row', gap: space.sm, padding: space.md, borderRadius: radius.md, borderWidth: 1, alignItems: 'flex-start' },
});
