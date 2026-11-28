import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { monthLabel } from '../lib/budget';
import { colors } from './theme';

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type Props = {
  currentMonth: string;
  existing: Set<string>;
  onAdd: (month: string, mode: 'copy' | 'empty') => void;
};

/** Lets you pick an earlier month to fill in. Months that already exist, and future months, can't be picked. */
export function AddMonthPicker({ currentMonth, existing, onAdd }: Props) {
  const [open, setOpen] = useState(false);
  const currentYear = Number(currentMonth.slice(0, 4));
  const [year, setYear] = useState(currentYear);
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<'copy' | 'empty'>('copy');

  const close = () => {
    setOpen(false);
    setSelected(null);
  };

  if (!open) {
    return (
      <Pressable style={styles.addButton} onPress={() => setOpen(true)} accessibilityRole="button">
        <Text style={styles.addText}>+ Add a past month</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Add a past month</Text>

      <View style={styles.yearRow}>
        <Pressable onPress={() => setYear(year - 1)} style={styles.yearArrow} accessibilityLabel="Previous year">
          <Text style={styles.yearArrowText}>‹</Text>
        </Pressable>
        <Text style={styles.year}>{year}</Text>
        <Pressable
          onPress={() => setYear(Math.min(year + 1, currentYear))}
          style={[styles.yearArrow, year >= currentYear && styles.disabled]}
          disabled={year >= currentYear}
          accessibilityLabel="Next year"
        >
          <Text style={styles.yearArrowText}>›</Text>
        </Pressable>
      </View>

      <View style={styles.grid}>
        {SHORT.map((label, i) => {
          const key = `${year}-${String(i + 1).padStart(2, '0')}`;
          const taken = existing.has(key);
          const future = key > currentMonth;
          const disabled = taken || future;
          const isSelected = selected === key;
          return (
            <Pressable
              key={key}
              disabled={disabled}
              onPress={() => setSelected(key)}
              style={[styles.chip, isSelected && styles.chipSelected, disabled && styles.disabled]}
              accessibilityRole="button"
              accessibilityLabel={`${monthLabel(key)}${taken ? ', already added' : ''}`}
              accessibilityState={{ selected: isSelected, disabled }}
            >
              <Text style={[styles.chipText, isSelected && styles.chipTextSelected]}>{label}</Text>
              {taken && <Text style={styles.chipNote}>added</Text>}
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>Start it with</Text>
      <View style={styles.modeRow}>
        {(
          [
            ['copy', 'Income + fixed expenses'],
            ['empty', 'Nothing (blank)'],
          ] as const
        ).map(([value, text]) => (
          <Pressable
            key={value}
            onPress={() => setMode(value)}
            style={[styles.mode, mode === value && styles.chipSelected]}
            accessibilityRole="radio"
            accessibilityState={{ checked: mode === value }}
          >
            <Text style={[styles.chipText, mode === value && styles.chipTextSelected]}>{text}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.buttons}>
        <Pressable onPress={close} style={styles.textButton} accessibilityRole="button">
          <Text style={styles.textButtonLabel}>Cancel</Text>
        </Pressable>
        <Pressable
          disabled={!selected}
          onPress={() => {
            if (!selected) return;
            onAdd(selected, mode);
            close();
          }}
          style={[styles.saveButton, !selected && styles.disabled]}
          accessibilityRole="button"
        >
          <Text style={styles.saveLabel}>{selected ? `Add ${monthLabel(selected)}` : 'Pick a month'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  addButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    marginBottom: 16,
  },
  addText: { fontSize: 16, color: colors.primary, fontWeight: '500' },
  card: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  title: { fontSize: 17, fontWeight: '600', color: colors.text },
  yearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24 },
  yearArrow: { paddingHorizontal: 14, paddingVertical: 4 },
  yearArrowText: { fontSize: 26, color: colors.primary },
  year: { fontSize: 18, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    width: '22%',
    flexGrow: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 15, color: colors.text },
  chipTextSelected: { color: '#fff', fontWeight: '600' },
  chipNote: { fontSize: 11, color: colors.muted },
  disabled: { opacity: 0.4 },
  label: { fontSize: 14, color: colors.muted },
  modeRow: { flexDirection: 'row', gap: 8 },
  mode: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 8 },
  textButton: { paddingVertical: 8, paddingHorizontal: 10 },
  textButtonLabel: { fontSize: 16, color: colors.muted, fontWeight: '500' },
  saveButton: { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 16 },
  saveLabel: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
