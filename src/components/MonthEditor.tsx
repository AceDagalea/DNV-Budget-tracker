import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { monthLabel, summarize } from '../lib/budget';
import { formatEuro } from '../lib/money';
import { useBudget } from '../state/BudgetContext';
import { ItemList } from './ItemList';
import { colors } from './theme';

/** Income, fixed expenses and leftover for one month, all editable. */
export function MonthEditor({ month }: { month: string }) {
  const { ready, data, saveItem, deleteItem } = useBudget();

  if (!ready) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  const record = data.months[month] ?? { month, incomes: [], expenses: [] };
  const { income, expenses, leftover, deductible } = summarize(record);

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.month}>{monthLabel(month)}</Text>

      <View style={styles.summary}>
        <Text style={styles.summaryLabel}>Left over after fixed expenses</Text>
        <Text style={[styles.leftover, { color: leftover < 0 ? colors.negative : colors.positive }]}>
          {formatEuro(leftover)}
        </Text>
        <Text style={styles.summaryDetail}>
          {formatEuro(income)} income − {formatEuro(expenses)} expenses
        </Text>
        {deductible > 0 && (
          <Text style={styles.summaryDeductible}>Tax-deductible expenses: {formatEuro(deductible)}</Text>
        )}
      </View>

      <ItemList
        title="Monthly income"
        items={record.incomes}
        addLabel="Add income"
        namePlaceholder="Whose income, e.g. Ian"
        onSave={(item) => saveItem(month, 'incomes', item)}
        onDelete={(id) => deleteItem(month, 'incomes', id)}
      />
      <ItemList
        title="Fixed expenses"
        items={record.expenses}
        addLabel="Add expense"
        namePlaceholder="Expense, e.g. Rent"
        onSave={(item) => saveItem(month, 'expenses', item)}
        onDelete={(id) => deleteItem(month, 'expenses', id)}
        withDeductible
      />
      <Text style={styles.hint}>Tap any line to edit or delete it. A new month starts with last month's items.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, paddingBottom: 40 },
  month: { fontSize: 15, color: colors.muted, marginBottom: 8 },
  summary: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryLabel: { fontSize: 15, color: colors.muted },
  leftover: { fontSize: 34, fontWeight: '700', marginVertical: 4, fontVariant: ['tabular-nums'] },
  summaryDetail: { fontSize: 14, color: colors.muted, fontVariant: ['tabular-nums'] },
  summaryDeductible: { fontSize: 14, color: colors.positive, marginTop: 6, fontVariant: ['tabular-nums'] },
  hint: { fontSize: 13, color: colors.muted, textAlign: 'center' },
});
