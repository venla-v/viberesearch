import { Modal, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { TOUCH, useTheme } from '../lib/theme';

export interface SheetAction {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
}

/** Cross-platform action list (Android alerts are limited to three buttons). */
export function ActionSheet({ title, actions, visible, onClose }: { title?: string; actions: SheetAction[]; visible: boolean; onClose: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={onClose} accessibilityLabel={t('common.close')} />
      <View accessibilityViewIsModal style={{ backgroundColor: theme.card, padding: 12, paddingBottom: 32, gap: 4, borderTopLeftRadius: 16, borderTopRightRadius: 16 }}>
        {title ? <Text style={{ color: theme.textMuted, fontSize: 15, padding: 8 }}>{title}</Text> : null}
        {[...actions, { label: t('common.cancel'), onPress: () => undefined }].map((a, i) => (
          <Pressable
            key={i}
            disabled={'disabled' in a && a.disabled}
            accessibilityRole="button"
            onPress={() => {
              onClose();
              // Let the sheet finish closing before opening an alert or another modal (iOS).
              setTimeout(a.onPress, 350);
            }}
            style={({ pressed }) => ({ minHeight: TOUCH + 4, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10, opacity: 'disabled' in a && a.disabled ? 0.4 : pressed ? 0.6 : 1 })}
          >
            <Text style={{ fontSize: 18, color: 'destructive' in a && a.destructive ? theme.danger : theme.text, fontWeight: i === actions.length ? '700' : '500' }}>{a.label}</Text>
          </Pressable>
        ))}
      </View>
    </Modal>
  );
}
