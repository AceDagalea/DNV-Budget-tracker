import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { emptyMonth, monthLabel, perPerson, summarize } from '../lib/budget';
import { formatEuro } from '../lib/money';
import { useBudget } from '../state/BudgetContext';
import { ItemList } from './ItemList';
import { colors } from './theme';

type Section = 'income' | 'fixed' | 'oneOff';

type Props = {
  month: string;
  /** Which lists to show. Defaults to all three. */
  sections?: Section[];
  hint?: string;
};

/** Summary plus editable income, fixed expenses and one-off expenses for one month. */
export function MonthEditor({ month, sections = ['income', 'fixed', 'oneOff'], hint }: Props) {
  const { ready, data, saveItem, deleteItem } = useBudget();

  if (!ready) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  const record = data.months[month] ?? emptyMonth(month);
  const { income, expenses, oneOff, leftover, deductible } = summarize(record);
  const show = (s: Section) => sections.includes(s);
  const payers = record.incomes.map((i) => i.name);
  const { people } = perPerson(record);

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.month}>{monthLabel(month)}</Text>

      <View style={styles.summary}>
        <Text style={styles.summaryLabel}>Left to save this month</Text>
        <Text style={[styles.leftover, { color: leftover < 0 ? colors.negative : colors.positive }]}>
          {formatEuro(leftover)}
        </Text>
        <View style={styles.breakdown}>
          <Row label="Income" value={income} />
          <Row label="Fixed expenses" value={-expenses} />
          <Row label="One-off spending" value={-oneOff} />
        </View>
        {people.length > 1 && (
          <View style={styles.people}>
            <Text style={styles.peopleTitle}>Left for each person</Text>
            {people.map((p, idx) => (
              <View key={`${p.name}-${idx}`} style={styles.row}>
                <Text style={styles.personName}>{p.name}</Text>
                <Text style={[styles.personValue, { color: p.left < 0 ? colors.negative : colors.text }]}>
                  {formatEuro(p.left)}
                </Text>
              </View>
            ))}
          </View>
        )}
        {deductible > 0 && (
          <Text style={styles.summaryDeductible}>Tax-deductible expenses: {formatEuro(deductible)}</Text>
        )}
      </View>

      {show('income') && (
        <ItemList
          title="Monthly income"
          items={record.incomes}
          addLabel="Add income"
          namePlaceholder="Whose income, e.g. Ian"
          onSave={(item) => saveItem(month, 'incomes', item)}
          onDelete={(id) => deleteItem(month, 'incomes', id)}
        />
      )}
      {show('fixed') && (
        <ItemList
          title="Fixed expenses"
          items={record.expenses}
          addLabel="Add fixed expense"
          namePlaceholder="Expense, e.g. Rent"
          onSave={(item) => saveItem(month, 'expenses', item)}
          onDelete={(id) => deleteItem(month, 'expenses', id)}
          withDeductible
          payers={payers}
        />
      )}
      {show('oneOff') && (
        <ItemList
          title="One-off spending"
          items={record.oneOffs}
          addLabel="Add one-off expense"
          namePlaceholder="What was it, e.g. New laptop"
          amountPlaceholder="Amount (€)"
          onSave={(item) => saveItem(month, 'oneOffs', item)}
          onDelete={(id) => deleteItem(month, 'oneOffs', id)}
          withDeductible
          payers={payers}
        />
      )}
      {hint && <Text style={styles.hint}>{hint}</Text>}
    </ScrollView>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{formatEuro(value)}</Text>
    </View>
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
  breakdown: { marginTop: 4, gap: 2 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  rowLabel: { fontSize: 14, color: colors.muted },
  rowValue: { fontSize: 14, color: colors.muted, fontVariant: ['tabular-nums'] },
  people: { marginTop: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: 2 },
  peopleTitle: { fontSize: 14, color: colors.muted, marginBottom: 2 },
  personName: { fontSize: 15, color: colors.text },
  personValue: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  summaryDeductible: { fontSize: 14, color: colors.positive, marginTop: 8, fontVariant: ['tabular-nums'] },
  hint: { fontSize: 13, color: colors.muted, textAlign: 'center' },
});
