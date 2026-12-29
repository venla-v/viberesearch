import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { TOUCH, TOUCH_LARGE, useTheme } from '../lib/theme';

export function Screen({ children, scroll = true, padded = true }: { children: ReactNode; scroll?: boolean; padded?: boolean }) {
  const theme = useTheme();
  const content = <View style={[padded && styles.padded, { gap: 12 }]}>{children}</View>;
  return (
    <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: theme.bg }}>
      {scroll ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 48 }}>
          {content}
        </ScrollView>
      ) : (
        content
      )}
    </SafeAreaView>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

export function Button({
  title,
  onPress,
  variant = 'primary',
  large,
  disabled,
  loading,
  accessibilityLabel,
  accessibilityHint,
  style,
  icon,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  large?: boolean;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  icon?: string;
}) {
  const t = useTheme();
  const bg = { primary: t.primary, secondary: t.card, danger: t.danger, ghost: 'transparent' }[variant];
  const fg = { primary: t.onPrimary, secondary: t.text, danger: t.onDanger, ghost: t.primary }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      style={({ pressed }) => [
        styles.button,
        {
          minHeight: large ? TOUCH_LARGE : TOUCH,
          backgroundColor: bg,
          borderColor: variant === 'secondary' ? t.border : 'transparent',
          opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text style={[styles.buttonText, { color: fg, fontSize: large ? 18 : 16 }]} maxFontSizeMultiplier={1.6}>
          {icon ? `${icon}  ` : ''}
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return <View style={[styles.card, { backgroundColor: t.card, borderColor: t.border }, style]}>{children}</View>;
}

export function H1({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.h1, { color: t.text }]}>
      {children}
    </Text>
  );
}

export function H2({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.h2, { color: t.text }]}>
      {children}
    </Text>
  );
}

export function Body({ children, muted, style, ...rest }: TextProps & { children: ReactNode; muted?: boolean }) {
  const t = useTheme();
  return (
    <Text {...rest} style={[{ color: muted ? t.textMuted : t.text, fontSize: 16, lineHeight: 22 }, style]}>
      {children}
    </Text>
  );
}

export function Field({ label, error, style, ...props }: TextInputProps & { label: string; error?: string | null }) {
  const t = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: t.text, fontWeight: '600', fontSize: 15 }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={t.textMuted}
        style={[styles.input, { color: t.text, backgroundColor: t.inputBg, borderColor: error ? t.danger : t.border }, style]}
        {...props}
      />
      {error ? (
        <Text accessibilityLiveRegion="polite" style={{ color: t.danger, fontSize: 14 }}>
          {error}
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
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.segmented, { borderColor: t.border }]}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={[styles.segment, { backgroundColor: selected ? t.primary : t.card }]}
          >
            <Text style={{ color: selected ? t.onPrimary : t.text, fontWeight: selected ? '700' : '500' }} maxFontSizeMultiplier={1.4}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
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
      style={[styles.chip, { backgroundColor: selected ? t.primary : t.card, borderColor: selected ? t.primary : t.border }]}
    >
      <Text style={{ color: selected ? t.onPrimary : t.text, fontWeight: selected ? '700' : '400' }}>
        {selected ? '✓ ' : ''}
        {label}
      </Text>
    </Pressable>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function ListItem({
  title,
  subtitle,
  onPress,
  right,
  accessibilityHint,
}: {
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: ReactNode;
  accessibilityHint?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [styles.listItem, { backgroundColor: t.card, borderColor: t.border, opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: t.text, fontSize: 17, fontWeight: '600' }}>{title}</Text>
        {subtitle ? <Text style={{ color: t.textMuted, fontSize: 14 }}>{subtitle}</Text> : null}
      </View>
      {right}
    </Pressable>
  );
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={{ paddingVertical: 24, alignItems: 'center', gap: 4 }}>
      <Body>{title}</Body>
      {hint ? <Body muted style={{ textAlign: 'center' }}>{hint}</Body> : null}
    </View>
  );
}

/** Cross-platform text prompt (Alert.prompt is iOS-only). */
export function PromptModal({
  visible,
  title,
  label,
  initial = '',
  confirmLabel,
  secure,
  onCancel,
  onSubmit,
}: {
  visible: boolean;
  title: string;
  label: string;
  initial?: string;
  confirmLabel: string;
  secure?: boolean;
  onCancel: () => void;
  onSubmit: (value: string) => void;
}) {
  const t = useTheme();
  const { t: tr } = useTranslation();
  const [value, setValue] = useState(initial);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} onShow={() => setValue(initial)}>
      <View style={styles.backdrop}>
        <View style={[styles.dialog, { backgroundColor: t.card }]} accessibilityViewIsModal>
          <H2>{title}</H2>
          <Field label={label} value={value} onChangeText={setValue} autoFocus secureTextEntry={secure} onSubmitEditing={() => onSubmit(value)} />
          <Row style={{ justifyContent: 'flex-end' }}>
            <Button title={tr('common.cancel')} variant="ghost" onPress={onCancel} />
            <Button title={confirmLabel} onPress={() => onSubmit(value)} />
          </Row>
        </View>
      </View>
    </Modal>
  );
}

/** Bottom "undo" snackbar for destructive actions (NFR-5). */
export function UndoBar({ message, onUndo, onDismiss }: { message: string | null; onUndo: () => void; onDismiss: () => void }) {
  const t = useTheme();
  const { t: tr } = useTranslation();
  if (!message) return null;
  return (
    <View accessibilityLiveRegion="polite" style={[styles.undo, { backgroundColor: t.text }]}>
      <Text style={{ color: t.bg, flex: 1, fontSize: 16 }}>{message}</Text>
      <Pressable onPress={onUndo} accessibilityRole="button" style={{ minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: 12 }}>
        <Text style={{ color: t.bg, fontWeight: '800', fontSize: 16, textDecorationLine: 'underline' }}>{tr('common.undo')}</Text>
      </Pressable>
      <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel={tr('common.dismiss')} style={{ minHeight: TOUCH, minWidth: TOUCH, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: t.bg, fontSize: 18 }}>✕</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  padded: { padding: 16 },
  button: { borderRadius: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  buttonText: { fontWeight: '700' },
  card: { borderRadius: 14, padding: 14, borderWidth: StyleSheet.hairlineWidth, gap: 8 },
  h1: { fontSize: 28, fontWeight: '800' },
  h2: { fontSize: 20, fontWeight: '700' },
  input: { minHeight: TOUCH, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 17 },
  segmented: { flexDirection: 'row', borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  segment: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  chip: { minHeight: 40, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, justifyContent: 'center' },
  listItem: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 60, padding: 14, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 },
  dialog: { borderRadius: 16, padding: 20, gap: 16 },
  undo: { position: 'absolute', left: 12, right: 12, bottom: 24, borderRadius: 12, paddingLeft: 16, flexDirection: 'row', alignItems: 'center' },
});
