import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { AddMonthPicker } from '../../components/AddMonthPicker';
import { colors } from '../../components/theme';
import { history, monthLabel } from '../../lib/budget';
import { formatEuro } from '../../lib/money';
import { useBudget } from '../../state/BudgetContext';

export default function History() {
  const { data, currentMonth, addMonth } = useBudget();
  const rows = history(data);
  const totalSaved = rows.length ? rows[0].cumulativeSavings : 0;

  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => r.month}
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        <>
          <View style={styles.summary}>
            <Text style={styles.summaryLabel}>Total saved, all months</Text>
            <Text style={[styles.big, { color: totalSaved < 0 ? colors.negative : colors.positive }]}>
              {formatEuro(totalSaved)}
            </Text>
          </View>
          <AddMonthPicker
            currentMonth={currentMonth}
            existing={new Set(Object.keys(data.months))}
            onAdd={(month, mode) => {
              addMonth(month, mode);
              router.push(`/month/${month}`);
            }}
          />
        </>
      }
      ListEmptyComponent={<Text style={styles.empty}>No months yet.</Text>}
      renderItem={({ item }) => (
        <Pressable
          style={styles.row}
          accessibilityRole="button"
          onPress={() => (item.month === currentMonth ? router.navigate('/') : router.push(`/month/${item.month}`))}
        >
          <View style={styles.rowTop}>
            <Text style={styles.month}>
              {monthLabel(item.month)}
              {item.month === currentMonth ? '  ·  this month' : ''}
            </Text>
            <Text style={[styles.leftover, { color: item.leftover < 0 ? colors.negative : colors.positive }]}>
              {formatEuro(item.leftover)}
            </Text>
          </View>
          <Text style={styles.detail}>
            Income {formatEuro(item.income)}  ·  Spent {formatEuro(item.expenses + item.oneOff)}
          </Text>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  summary: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryLabel: { fontSize: 15, color: colors.muted },
  big: { fontSize: 30, fontWeight: '700', marginTop: 4, fontVariant: ['tabular-nums'] },
  empty: { textAlign: 'center', color: colors.muted, marginTop: 24 },
  row: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  month: { fontSize: 16, fontWeight: '600', color: colors.text },
  leftover: { fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
  detail: { fontSize: 14, color: colors.muted, fontVariant: ['tabular-nums'] },
});
