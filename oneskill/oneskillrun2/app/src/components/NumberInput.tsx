import React, { useEffect, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { parseNumber } from '@/core/units';
import { useTheme } from '@/theme';
import { IconButton, styles } from './ui';
import { s } from '@/i18n';

/** Numeric field with −/+ buttons. Keeps the typed text while focused, commits valid numbers. */
export function Stepper({
  value,
  onChange,
  step,
  label,
  integer,
  testID,
}: {
  value: number;
  onChange: (v: number) => void;
  step: number;
  label: string;
  integer?: boolean;
  testID?: string;
}) {
  const t = useTheme();
  const show = (v: number) => (v === 0 ? '' : String(integer ? Math.round(v) : Math.round(v * 100) / 100));
  const [text, setText] = useState(show(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(show(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const commit = (txt: string) => {
    const n = parseNumber(txt);
    if (txt.trim() === '') onChange(0);
    else if (n !== null) onChange(integer ? Math.round(n) : n);
  };
  const bump = (d: number) => {
    const next = Math.max(0, Math.round((value + d) * 100) / 100);
    setText(show(next));
    onChange(next);
  };

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 128 }}>
      <IconButton icon="remove" label={`${s.workout.decrease} ${label}`} onPress={() => bump(-step)} style={{ minWidth: 40 }} />
      <TextInput
        testID={testID}
        value={text}
        onChangeText={(x) => {
          setText(x);
          commit(x);
        }}
        onFocus={() => (focused.current = true)}
        onBlur={() => {
          focused.current = false;
          setText(show(value));
        }}
        keyboardType={integer ? 'number-pad' : 'decimal-pad'}
        inputMode={integer ? 'numeric' : 'decimal'}
        selectTextOnFocus
        autoCorrect={false}
        autoCapitalize="none"
        autoComplete="off"
        accessibilityLabel={label}
        placeholder="0"
        placeholderTextColor={t.muted}
        maxFontSizeMultiplier={1.4}
        style={[styles.input, { flex: 1, minWidth: 52, textAlign: 'center', paddingHorizontal: 4, backgroundColor: t.input, borderColor: t.border, color: t.text, fontWeight: '700' }]}
      />
      <IconButton icon="add" label={`${s.workout.increase} ${label}`} onPress={() => bump(step)} style={{ minWidth: 40 }} />
    </View>
  );
}
