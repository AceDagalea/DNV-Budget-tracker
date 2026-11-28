import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { LineItem, deductibleAmount, newId, parsePercent, sum } from '../lib/budget';
import { centsToInput, formatEuro, parseAmount } from '../lib/money';
import { colors } from './theme';

type Props = {
  title: string;
  items: LineItem[];
  addLabel: string;
  namePlaceholder: string;
  onSave: (item: LineItem) => void;
  onDelete: (id: string) => void;
  /** Show the "tax deductible" toggle and percentage (used for expenses). */
  withDeductible?: boolean;
  amountPlaceholder?: string;
  /** Income names an expense can be paid from. When given, a "Paid from" picker is shown. */
  payers?: string[];
};

/** A card listing items with a total, where each row can be edited or deleted in place. */
export function ItemList({
  title,
  items,
  addLabel,
  namePlaceholder,
  onSave,
  onDelete,
  withDeductible,
  amountPlaceholder = 'Amount per month (€)',
  payers,
}: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.total}>{formatEuro(sum(items))}</Text>
      </View>

      {items.map((item) =>
        editingId === item.id ? (
          <ItemEditor
            key={item.id}
            initial={item}
            namePlaceholder={namePlaceholder}
            withDeductible={withDeductible}
            amountPlaceholder={amountPlaceholder}
            payers={payers}
            onCancel={() => setEditingId(null)}
            onSave={(fields) => {
              onSave({ id: item.id, ...fields });
              setEditingId(null);
            }}
            onDelete={() =>
              Alert.alert('Delete item?', `Remove "${item.name}" from this month?`, [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: () => {
                    onDelete(item.id);
                    setEditingId(null);
                  },
                },
              ])
            }
          />
        ) : (
          <Pressable
            key={item.id}
            style={styles.row}
            onPress={() => setEditingId(item.id)}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${item.name}, ${formatEuro(item.amount)}`}
          >
            <View style={styles.rowMain}>
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.amount}>{formatEuro(item.amount)}</Text>
            </View>
            {payers && payers.length > 0 && (
              <Text style={styles.payerNote}>
                {item.paidFrom && payers.includes(item.paidFrom) ? `Paid from ${item.paidFrom}` : 'Shared'}
              </Text>
            )}
            {withDeductible && item.deductiblePercent ? (
              <Text style={styles.deductibleNote}>
                Tax deductible{item.deductiblePercent < 100 ? ` · ${item.deductiblePercent}%` : ''} ·{' '}
                {formatEuro(deductibleAmount(item))}
              </Text>
            ) : null}
          </Pressable>
        ),
      )}

      {editingId === 'new' ? (
        <ItemEditor
          namePlaceholder={namePlaceholder}
          withDeductible={withDeductible}
          amountPlaceholder={amountPlaceholder}
          payers={payers}
          onCancel={() => setEditingId(null)}
          onSave={(fields) => {
            onSave({ id: newId(), ...fields });
            setEditingId(null);
          }}
        />
      ) : (
        <Pressable style={styles.addButton} onPress={() => setEditingId('new')} accessibilityRole="button">
          <Text style={styles.addText}>+ {addLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

function ItemEditor({
  initial,
  namePlaceholder,
  withDeductible,
  amountPlaceholder,
  payers,
  onSave,
  onCancel,
  onDelete,
}: {
  initial?: LineItem;
  namePlaceholder: string;
  withDeductible?: boolean;
  amountPlaceholder?: string;
  payers?: string[];
  onSave: (fields: Omit<LineItem, 'id'>) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial ? centsToInput(initial.amount) : '');
  const [deductible, setDeductible] = useState(Boolean(initial?.deductiblePercent));
  const [percent, setPercent] = useState(String(initial?.deductiblePercent ?? 100));
  const [paidFrom, setPaidFrom] = useState<string | undefined>(
    initial?.paidFrom && payers?.includes(initial.paidFrom) ? initial.paidFrom : undefined,
  );
  const [error, setError] = useState<string | null>(null);

  const cents = parseAmount(amount);
  const pct = parsePercent(percent);

  const submit = () => {
    if (!name.trim()) return setError('Add a name.');
    if (cents === null) return setError('Enter an amount like 45 or 45,50.');
    if (withDeductible && deductible && pct === null) return setError('Enter a deductible percentage from 1 to 100.');
    const fields: Omit<LineItem, 'id'> = { name: name.trim(), amount: cents };
    if (withDeductible && deductible && pct !== null) fields.deductiblePercent = pct;
    if (payers && paidFrom) fields.paidFrom = paidFrom;
    onSave(fields);
  };

  return (
    <View style={styles.editor}>
      <TextInput
        style={styles.input}
        placeholder={namePlaceholder}
        value={name}
        onChangeText={setName}
        autoFocus={!initial}
        returnKeyType="next"
      />
      <TextInput
        style={styles.input}
        placeholder={amountPlaceholder}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        onSubmitEditing={submit}
      />
      {payers && payers.length > 0 && (
        <View style={styles.optionBox}>
          <Text style={styles.switchLabel}>Paid from</Text>
          <View style={styles.chips}>
            {[undefined, ...payers.filter((p, i) => payers.indexOf(p) === i)].map((p) => {
              const selected = paidFrom === p;
              return (
                <Pressable
                  key={p ?? '__shared'}
                  onPress={() => setPaidFrom(p)}
                  style={[styles.chip, selected && styles.chipSelected]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{p ?? 'Shared'}</Text>
                </Pressable>
              );
            })}
          </View>
          {!paidFrom && payers.length > 1 && (
            <Text style={styles.deductiblePreview}>Shared costs are split in proportion to each income.</Text>
          )}
        </View>
      )}
      {withDeductible && (
        <View style={styles.optionBox}>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Tax deductible</Text>
            <Switch
              value={deductible}
              onValueChange={setDeductible}
              accessibilityLabel="Tax deductible"
              trackColor={{ true: colors.primary, false: colors.border }}
            />
          </View>
          {deductible && (
            <>
              <View style={styles.percentRow}>
                <Text style={styles.percentLabel}>Deductible share</Text>
                <TextInput
                  style={[styles.input, styles.percentInput]}
                  value={percent}
                  onChangeText={setPercent}
                  keyboardType="decimal-pad"
                  accessibilityLabel="Deductible percentage"
                  selectTextOnFocus
                />
                <Text style={styles.percentLabel}>%</Text>
              </View>
              {cents !== null && pct !== null && (
                <Text style={styles.deductiblePreview}>
                  {formatEuro(deductibleAmount({ id: '', name: '', amount: cents, deductiblePercent: pct }))} of{' '}
                  {formatEuro(cents)} counts as deductible
                </Text>
              )}
            </>
          )}
        </View>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.editorButtons}>
        {onDelete && (
          <Pressable onPress={onDelete} style={styles.textButton} accessibilityRole="button">
            <Text style={[styles.textButtonLabel, { color: colors.negative }]}>Delete</Text>
          </Pressable>
        )}
        <View style={{ flex: 1 }} />
        <Pressable onPress={onCancel} style={styles.textButton} accessibilityRole="button">
          <Text style={styles.textButtonLabel}>Cancel</Text>
        </Pressable>
        <Pressable onPress={submit} style={styles.saveButton} accessibilityRole="button">
          <Text style={styles.saveLabel}>Save</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  title: { fontSize: 17, fontWeight: '600', color: colors.text },
  total: { fontSize: 17, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  row: {
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  rowMain: { flexDirection: 'row', justifyContent: 'space-between' },
  deductibleNote: { fontSize: 13, color: colors.positive, marginTop: 2, fontVariant: ['tabular-nums'] },
  optionBox: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, gap: 10 },
  payerNote: { fontSize: 13, color: colors.muted, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 14 },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 15, color: colors.text },
  chipTextSelected: { color: '#fff', fontWeight: '600' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  switchLabel: { fontSize: 16, color: colors.text },
  percentRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  percentLabel: { fontSize: 15, color: colors.muted },
  percentInput: { width: 80, textAlign: 'right' },
  deductiblePreview: { fontSize: 13, color: colors.muted, fontVariant: ['tabular-nums'] },
  name: { fontSize: 16, color: colors.text, flexShrink: 1, marginRight: 12 },
  amount: { fontSize: 16, color: colors.text, fontVariant: ['tabular-nums'] },
  addButton: { paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  addText: { fontSize: 16, color: colors.primary, fontWeight: '500' },
  editor: { paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: 8 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.text,
  },
  error: { color: colors.negative, fontSize: 14 },
  editorButtons: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  textButton: { paddingVertical: 8, paddingHorizontal: 10 },
  textButtonLabel: { fontSize: 16, color: colors.muted, fontWeight: '500' },
  saveButton: { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 18 },
  saveLabel: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
