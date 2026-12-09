import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { tr } from '../i18n';
import { MonthRecord, budgetProgress } from '../lib/budget';
import { Cents, formatEuro } from '../lib/money';
import { colors } from '../ui/cuenta-theme';
import { T, pressedStyle } from '../ui/kit';
import { cardShadow, radius, useTheme } from '../ui/theme';

/** How much of a budget is spent. Red once it's over. `onHero` is for the blue hero card. */
export function BudgetBar({ spent, budget, onHero }: { spent: Cents; budget: Cents; onHero?: boolean }) {
  const { c } = useTheme();
  const over = spent > budget;
  const share = budget > 0 ? Math.min(1, spent / budget) : spent > 0 ? 1 : 0;
  const fill = over ? (onHero ? '#FFB4A2' : c.danger) : onHero ? colors.saffron : c.selected;
  return (
    <View
      style={{ height: 10, borderRadius: 9, overflow: 'hidden', backgroundColor: onHero ? 'rgba(255,255,255,0.25)' : c.divider }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={{ width: `${share * 100}%`, height: '100%', borderRadius: 9, backgroundColor: fill }} />
    </View>
  );
}

/** Home card: each budget tracked with receipts this month, with what's left. Tap one to open its receipts. */
export function BudgetsCard({ record }: { record: MonthRecord }) {
  const { c } = useTheme();
  const bills = record.expenses.filter((e) => e.tracked);
  if (!bills.length) return null;
  return (
    <View style={[{ backgroundColor: c.card, borderRadius: radius.lg, paddingHorizontal: 16, paddingVertical: 4 }, cardShadow(c)]}>
      {bills.map((b, i) => {
        const p = budgetProgress(record, b);
        const over = p.left < 0;
        const left = over ? tr('{x} over', { x: formatEuro(-p.left) }) : tr('{x} left', { x: formatEuro(p.left) });
        return (
          <Pressable
            key={b.id}
            onPress={() => router.push({ pathname: '/budget-receipts', params: { month: record.month, id: b.id } })}
            style={({ pressed }) => [
              { gap: 8, minHeight: 64, paddingVertical: 14, borderTopWidth: i ? 1 : 0, borderTopColor: c.divider },
              pressed && pressedStyle,
            ]}
            accessibilityRole="button"
            accessibilityLabel={tr('{name} budget: {spent} spent of {budget}, {left}. Open receipts', {
              name: b.name,
              spent: formatEuro(p.spent),
              budget: formatEuro(p.budget),
              left,
            })}
          >
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
              <T v="bold" style={{ flex: 1 }} numberOfLines={1}>
                {b.name}
              </T>
              <T v="bold" color={over ? c.danger : c.save}>
                {left}
              </T>
            </View>
            <BudgetBar spent={p.spent} budget={p.budget} />
            <T v="sub">{tr('{spent} of {budget} spent', { spent: formatEuro(p.spent), budget: formatEuro(p.budget) })}</T>
          </Pressable>
        );
      })}
    </View>
  );
}
