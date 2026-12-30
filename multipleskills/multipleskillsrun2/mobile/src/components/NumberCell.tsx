import { useEffect, useRef, useState } from 'react';
import { TextInput } from 'react-native';
import { radius, TOUCH, useTheme } from '@/theme';

/**
 * Numeric input that keeps the user's text while typing ("62," or "62.") and reports a
 * parsed number (or null). Picks up outside changes when not focused.
 */
export function NumberCell({
  value, onChange, parse, format, label, decimal, width = 72, testID, done,
}: {
  value: number | null; onChange: (v: number | null) => void; parse: (s: string) => number | null; format: (v: number) => string;
  label: string; decimal?: boolean; width?: number; testID?: string; done?: boolean;
}) {
  const { c } = useTheme();
  const [text, setText] = useState(value == null ? '' : format(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value == null ? '' : format(value));
  }, [value, format]);
  return (
    <TextInput
      testID={testID}
      accessibilityLabel={label}
      value={text}
      onChangeText={(s) => {
        setText(s);
        onChange(parse(s));
      }}
      onFocus={() => { focused.current = true; }}
      onBlur={() => {
        focused.current = false;
        setText(value == null ? '' : format(value));
      }}
      selectTextOnFocus
      keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
      inputMode={decimal ? 'decimal' : 'numeric'}
      placeholder="–"
      placeholderTextColor={c.textMuted}
      maxLength={7}
      style={{
        width, minHeight: TOUCH - 4, borderRadius: radius.sm, textAlign: 'center', fontSize: 18, fontWeight: '700',
        color: c.text, backgroundColor: done ? c.accentSoft : c.surface2, borderWidth: 1, borderColor: done ? c.accent : c.border,
        fontVariant: ['tabular-nums'],
      }}
    />
  );
}
