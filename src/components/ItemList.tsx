import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { LineItem, newId, sum } from '../lib/budget';
import { Cents, centsToInput, formatEuro, parseAmount } from '../lib/money';
import { colors } from './theme';

type Props = {
  title: string;
  items: LineItem[];
  addLabel: string;
  namePlaceholder: string;
  onSave: (item: LineItem) => void;
  onDelete: (id: string) => void;
};

/** A card listing items with a total, where each row can be edited or deleted in place. */
export function ItemList({ title, items, addLabel, namePlaceholder, onSave, onDelete }: Props) {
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
            onCancel={() => setEditingId(null)}
            onSave={(name, amount) => {
              onSave({ ...item, name, amount });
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
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.amount}>{formatEuro(item.amount)}</Text>
          </Pressable>
        ),
      )}

      {editingId === 'new' ? (
        <ItemEditor
          namePlaceholder={namePlaceholder}
          onCancel={() => setEditingId(null)}
          onSave={(name, amount) => {
            onSave({ id: newId(), name, amount });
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
  onSave,
  onCancel,
  onDelete,
}: {
  initial?: LineItem;
  namePlaceholder: string;
  onSave: (name: string, amount: Cents) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial ? centsToInput(initial.amount) : '');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const cents = parseAmount(amount);
    if (!name.trim()) return setError('Add a name.');
    if (cents === null) return setError('Enter an amount like 45 or 45,50.');
    onSave(name.trim(), cents);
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
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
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
