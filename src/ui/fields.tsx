import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { TextInput, View } from 'react-native';

import { tr } from '../i18n';
import { Cents, centsToInput, parseAmount } from '../lib/money';
import { Pill, T } from './kit';
import { fonts, radius, useTheme } from './theme';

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
        <Pill key={o.value} label={tr(o.label)} on={o.value === value} onPress={() => onChange(o.value)} />
      ))}
    </View>
  );
}

export function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <T v="bold" style={{ fontSize: 15 }}>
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
  const { c, scale } = useTheme();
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
        backgroundColor: c.card,
        borderRadius: radius.md,
        borderWidth: error ? 2 : 1,
        borderColor: error ? c.danger : c.line,
        minHeight: 52,
        paddingHorizontal: 14,
        paddingVertical: 12,
        fontSize: 16 * scale,
        fontFamily: fonts.body,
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
        placeholder={placeholder ?? '0,00 €'}
        keyboardType="decimal-pad"
        label={label}
        error={error}
      />
      {error && (
        <T v="sub" color={c.danger} style={{ marginTop: 4 }}>
          {tr('Enter an amount like 1200 or 1.200,50')}
        </T>
      )}
    </View>
  );
}

/** "YYYY-MM-DD" ↔ "DD/MM/YYYY" text. Returns null for an invalid date. */
export function parseDayInput(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
export const dayToInput = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

/** Date typed as DD/MM/YYYY, saved when you leave the field. */
export function DateField({ value, onChange, label, optional }: { value?: string; onChange: (iso: string | undefined) => void; label: string; optional?: boolean }) {
  const { c } = useTheme();
  const [text, setText] = useState(dayToInput(value));
  const [error, setError] = useState(false);
  useEffect(() => setText(dayToInput(value)), [value]);
  const commit = () => {
    if (!text.trim() && optional) {
      setError(false);
      return onChange(undefined);
    }
    const iso = parseDayInput(text);
    setError(iso === null);
    if (iso) onChange(iso);
  };
  return (
    <View>
      <TextField value={text} onChangeText={setText} onBlur={commit} placeholder={tr('DD/MM/AAAA')} label={label} error={error} plain />
      {error && (
        <T v="sub" color={c.danger} style={{ marginTop: 4 }}>
          {tr('Enter a date like 08/12/2026')}
        </T>
      )}
    </View>
  );
}
