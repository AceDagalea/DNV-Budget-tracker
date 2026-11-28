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
};

/** A card listing items with a total, where each row can be edited or deleted in place. */
export function ItemList({ title, items, addLabel, namePlaceholder, onSave, onDelete, withDeductible }: Props) {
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
  onSave,
  onCancel,
  onDelete,
}: {
  initial?: LineItem;
  namePlaceholder: string;
  withDeductible?: boolean;
  onSave: (fields: Omit<LineItem, 'id'>) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial ? centsToInput(initial.amount) : '');
  const [deductible, setDeductible] = useState(Boolean(initial?.deductiblePercent));
  const [percent, setPercent] = useState(String(initial?.deductiblePercent ?? 100));
  const [error, setError] = useState<string | null>(null);

  const cents = parseAmount(amount);
  const pct = parsePercent(percent);

  const submit = () => {
    if (!name.trim()) return setError('Add a name.');
    if (cents === null) return setError('Enter an amount like 45 or 45,50.');
    if (withDeductible && deductible && pct === null) return setError('Enter a deductible percentage from 1 to 100.');
    const fields: Omit<LineItem, 'id'> = { name: name.trim(), amount: cents };
    if (withDeductible && deductible && pct !== null) fields.deductiblePercent = pct;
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
        placeholder="Amount per month (€)"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        onSubmitEditing={submit}
      />
      {withDeductible && (
        <View style={styles.deductibleBox}>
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
  deductibleBox: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, gap: 10 },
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
