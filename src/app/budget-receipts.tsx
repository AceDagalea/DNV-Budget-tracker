import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { BudgetBar } from '../features/BudgetBar';
import { useAddSheet } from '../features/AddSheet';
import { shortDate } from '../features/ItemRow';
import { tr } from '../i18n';
import { LineItem, budgetProgress, monthLabel } from '../lib/budget';
import { formatEuro } from '../lib/money';
import { useBudget } from '../state/BudgetContext';
import { Icon } from '../ui/Icon';
import { Card, Hero, IconButton, OutlineButton, PrimaryButton, Screen, T } from '../ui/kit';
import { useTheme } from '../ui/theme';

/** A bill tracked with receipts (e.g. Groceries): what's left of the budget, and every receipt with its items. */
export default function BudgetReceipts() {
  const { c } = useTheme();
  const params = useLocalSearchParams<{ month?: string; id?: string }>();
  const { data, currentMonth } = useBudget();
  const openSheet = useAddSheet();
  const month = params.month ?? currentMonth;
  const record = data.months[month];
  const bill = record?.expenses.find((e) => e.id === params.id && e.tracked);

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <IconButton icon="chevronLeft" label={tr('Back')} onPress={() => router.back()} />
      <T v="title" style={{ flex: 1 }} numberOfLines={2}>
        {bill?.name ?? tr('Budget')}
      </T>
    </View>
  );

  if (!record || !bill)
    return (
      <Screen>
        {header}
        <Card style={{ gap: 8 }}>
          <T v="body">{tr('This budget isn’t there any more. It may have been deleted or turned off.')}</T>
        </Card>
      </Screen>
    );

  const p = budgetProgress(record, bill);
  const over = p.left < 0;
  const monthName = monthLabel(month).split(' ')[0];
  const go = (manual: boolean) =>
    router.push({ pathname: '/receipt', params: { month, budget: bill.id, ...(manual ? { manual: '1' } : {}) } });

  return (
    <Screen>
      {header}
      <Hero strip>
        <T v="label" color={c.onPineMuted}>
          {over ? tr('Over budget in {m}', { m: monthName }) : tr('Left in {m}', { m: monthName })}
        </T>
        <T v="big" color={over ? '#FFB4A2' : '#fff'} fit>
          {formatEuro(Math.abs(p.left))}
        </T>
        <View style={{ marginTop: 10, marginBottom: 6 }}>
          <BudgetBar spent={p.spent} budget={p.budget} onHero />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <T v="sub" color={c.onPineMuted}>
            {tr('Spent {x}', { x: formatEuro(p.spent) })}
          </T>
          <T v="sub" color={c.onPineMuted}>
            {tr('Budget {x}', { x: formatEuro(p.budget) })}
          </T>
        </View>
      </Hero>

      <PrimaryButton accent label={tr('Scan a receipt')} onPress={() => go(false)} />
      <OutlineButton label={tr('Type a receipt in')} onPress={() => go(true)} />

      <T v="h3" style={{ marginTop: 4 }}>
        {tr(p.receipts.length === 1 ? '1 receipt' : '{n} receipts', { n: p.receipts.length })}
      </T>
      {p.receipts.length === 0 ? (
        <Card>
          <T v="body">{tr('No receipts in {m} yet. Each receipt you add comes off the budget.', { m: monthName })}</T>
        </Card>
      ) : (
        <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
          {p.receipts.map((r, i) => (
            <ReceiptRow key={r.id} item={r} month={month} first={i === 0} />
          ))}
        </Card>
      )}

      <OutlineButton label={tr('Compare prices across shops')} onPress={() => router.push('/prices')} />
      <PrimaryButton ghost label={tr('Change the budget')} onPress={() => openSheet({ kind: 'expenses', month, item: bill })} />
    </Screen>
  );
}

/** One receipt: shop, date, item count and total. Tap to show its items. */
function ReceiptRow({ item, month, first }: { item: LineItem; month: string; first?: boolean }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const lines = item.receipt?.lines ?? [];
  const title = item.receipt?.shop || item.name;
  const n = lines.length;
  const sub = [item.date ? tr(shortDate(item.date)) : null, n ? tr(n === 1 ? '1 item' : '{n} items', { n }) : tr('No items')]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={{ borderTopWidth: first ? 0 : 1, borderTopColor: c.divider, paddingBottom: open ? 12 : 0 }}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 12 }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${title}, ${sub}, ${formatEuro(item.amount)}`}
      >
        <View
          style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c.saveSoft, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="receipt" color={c.save} size={20} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="bold" numberOfLines={2}>
            {title}
          </T>
          <T v="sub">{sub}</T>
        </View>
        <T v="amount">{formatEuro(item.amount)}</T>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} color={c.muted} size={18} />
      </Pressable>
      {open && (
        <View style={{ marginLeft: 52, gap: 2 }}>
          {lines.map((l, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 8, paddingVertical: 4 }}>
              <T style={{ flex: 1, fontSize: 16 }}>{l.name}</T>
              <T v="amount" style={{ fontSize: 16 }} color={l.amount < 0 ? c.save : c.ink}>
                {formatEuro(l.amount)}
              </T>
            </View>
          ))}
          {n === 0 && <T v="sub">{tr('No items were saved with this receipt.')}</T>}
          <OutlineButton
            label={tr('Edit or delete this receipt')}
            onPress={() => router.push({ pathname: '/receipt', params: { edit: item.id, month } })}
          />
        </View>
      )}
    </View>
  );
}
