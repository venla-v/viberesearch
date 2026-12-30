import { useState } from 'react';
import type { StyleProp, TextStyle } from 'react-native';

import { parseNumber } from './core/units';
import { Input } from './ui';

// Free-text numeric input: lets the user type "62," mid-edit and only commits valid numbers.
export function NumberField({ value, onChange, label, placeholder, style, decimals = true }: {
  value: number | undefined; onChange: (v: number | undefined) => void; label: string; placeholder?: string; style?: StyleProp<TextStyle>; decimals?: boolean;
}) {
  const [text, setText] = useState(value == null ? '' : String(value));
  const [prev, setPrev] = useState(value);
  // Value changed from outside (e.g. unit switch): show it, unless the text already means the same number.
  if (value !== prev) {
    setPrev(value);
    if (parseNumber(text) !== (value ?? null)) setText(value == null ? '' : String(value));
  }
  return (
    <Input
      accessibilityLabel={label}
      value={text}
      placeholder={placeholder}
      keyboardType={decimals ? 'decimal-pad' : 'number-pad'}
      selectTextOnFocus
      inputMode={decimals ? 'decimal' : 'numeric'}
      onChangeText={(s) => {
        setText(s);
        const n = parseNumber(s);
        if (s.trim() === '') onChange(undefined);
        else if (n != null) onChange(decimals ? n : Math.round(n));
      }}
      style={[{ textAlign: 'center', minWidth: 64 }, style]}
    />
  );
}
