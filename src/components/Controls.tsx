import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Cents, centsToInput, formatEuro, parseAmount } from '../lib/money';
import { colors } from './theme';

/** A row of pill buttons where exactly one is selected. */
export function Choice<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T | undefined;
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <View style={styles.chips} accessibilityLabel={label}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[styles.chip, selected && styles.chipSelected]}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={label ? `${label}: ${o.label}` : o.label}
          >
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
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
  const [text, setText] = useState(value === null ? '' : centsToInput(value));
  const [error, setError] = useState(false);
  useEffect(() => {
    setText(value === null ? '' : centsToInput(value));
  }, [value]);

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
      <TextInput
        style={[styles.input, error && { borderColor: colors.negative }]}
        value={text}
        onChangeText={setText}
        onBlur={commit}
        onSubmitEditing={commit}
        placeholder={placeholder ?? '€0.00'}
        keyboardType="decimal-pad"
        accessibilityLabel={label}
      />
      {error && <Text style={styles.error}>Enter an amount like 1200 or 1.200,50</Text>}
    </View>
  );
}

export function Field({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {help && <Text style={styles.help}>{help}</Text>}
      {children}
    </View>
  );
}

export function SwitchRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.switchRow}>
      <Text style={[styles.label, { flex: 1 }]}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
        trackColor={{ true: colors.primary, false: colors.border }}
      />
    </View>
  );
}

export function Card({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <View style={styles.card}>
      {title && <Text style={styles.cardTitle}>{title}</Text>}
      {children}
    </View>
  );
}

export const money = formatEuro;

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 14 },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 15, color: colors.text },
  chipTextSelected: { color: '#fff', fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.text,
  },
  error: { color: colors.negative, fontSize: 13, marginTop: 4 },
  field: { gap: 6 },
  label: { fontSize: 16, color: colors.text, fontWeight: '500' },
  help: { fontSize: 13, color: colors.muted },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 16,
  },
  cardTitle: { fontSize: 17, fontWeight: '600', color: colors.text },
});
