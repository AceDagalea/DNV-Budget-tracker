import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { TextInput, View } from 'react-native';

import { Cents, centsToInput, parseAmount } from '../lib/money';
import { Pill, T } from './kit';
import { fonts, useTheme } from './theme';

/** A row of pills where exactly one is selected. */
export function Choice<K extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: K; label: string }[];
  value: K | undefined;
  onChange: (v: K) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => (
        <Pill key={o.value} label={o.label} on={o.value === value} onPress={() => onChange(o.value)} />
      ))}
    </View>
  );
}

export function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <T v="bold" style={{ fontSize: 14 }}>
        {label}
      </T>
      {help && <T v="sub">{help}</T>}
      {children}
    </View>
  );
}

export function TextField({
  value,
  onChangeText,
  placeholder,
  label,
  onBlur,
  keyboardType,
  error,
  secure,
  plain,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  label: string;
  onBlur?: () => void;
  keyboardType?: 'decimal-pad' | 'default' | 'email-address' | 'number-pad';
  error?: boolean;
  /** Hide what's typed, for keys and passwords. */
  secure?: boolean;
  /** No auto-capitalising or autocorrect, for codes, addresses and keys. */
  plain?: boolean;
}) {
  const { c } = useTheme();
  return (
    <TextInput
      secureTextEntry={secure}
      autoCapitalize={plain || secure ? 'none' : undefined}
      autoCorrect={plain || secure ? false : undefined}
      value={value}
      onChangeText={onChangeText}
      onBlur={onBlur}
      onSubmitEditing={onBlur}
      placeholder={placeholder}
      placeholderTextColor={c.muted}
      keyboardType={keyboardType}
      accessibilityLabel={label}
      style={{
        backgroundColor: c.page,
        borderRadius: 14,
        borderWidth: 1.5,
        borderColor: error ? c.danger : c.line,
        paddingHorizontal: 14,
        paddingVertical: 12,
        fontSize: 16,
        fontFamily: fonts.bodySemi,
        color: c.ink,
      }}
    />
  );
}

/** Euro amount input that saves when you leave the field. Empty = null. */
export function AmountField({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: Cents | null;
  onChange: (v: Cents | null) => void;
  placeholder?: string;
  label: string;
}) {
  const { c } = useTheme();
  const [text, setText] = useState(value === null ? '' : centsToInput(value));
  const [error, setError] = useState(false);
  useEffect(() => setText(value === null ? '' : centsToInput(value)), [value]);

  const commit = () => {
    if (text.trim() === '') {
      setError(false);
      return onChange(null);
    }
    const cents = parseAmount(text);
    setError(cents === null);
    if (cents !== null) onChange(cents);
  };

  return (
    <View>
      <TextField
        value={text}
        onChangeText={setText}
        onBlur={commit}
        placeholder={placeholder ?? '€0.00'}
        keyboardType="decimal-pad"
        label={label}
        error={error}
      />
      {error && (
        <T v="sub" color={c.danger} style={{ marginTop: 4 }}>
          Enter an amount like 1200 or 1.200,50
        </T>
      )}
    </View>
  );
}
