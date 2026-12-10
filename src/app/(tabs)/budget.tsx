import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAddSheet } from '../../features/AddSheet';
import { ItemRow, shortDate } from '../../features/ItemRow';
import { tr } from '../../i18n';
import { DEFAULT_BILLS } from '../../lib/onboarding';
import {
  LineItem,
  ListKind,
  MonthRecord,
  billCost,
  budgetData,
  budgetOf,
  budgetProgress,
  budgetRecord,
  fundSpending,
  history,
  looseSpending,
  partnerOn,
  monthLabel,
  shiftMonth,
  sum,
  summarize,
} from '../../lib/budget';
import { isBudgetName } from '../../lib/categories';
import { BudgetBar } from '../../features/BudgetBar';
import { FundsSection } from '../../features/Funds';
import { monthSetAside } from '../../lib/funds';
import { hasFeature } from '../../lib/premium';
import { formatEuro, formatEuroShort } from '../../lib/money';
import { useBudget } from '../../state/BudgetContext';
import { Icon } from '../../ui/Icon';
import { OVERVIEW_MAX } from '../../ui/layout';
import { MonthButton, MonthMark, MonthSheet } from '../../ui/MonthGrid';
import {
  Avatar,
  Card,
  CategoryIcon,
  Chip,
  CloseButton,
  Columns,
  Hero,
  IconButton,
  OutlineButton,
  PageTitle,
  Pill,
  PrimaryButton,
  Ring,
  SHEET_BACKDROP,
  Screen,
  Seg,
  T,
} from '../../ui/kit';
import { useToast } from '../../ui/Toast';
import { TAP_MIN, fonts, personColor, useTheme } from '../../ui/theme';

const TABS: { key: ListKind; label: string }[] = [
  { key: 'oneOffs', label: 'Spending' },
  { key: 'expenses', label: 'Bills' },
  { key: 'incomes', label: 'Income' },
];
const HINT: Record<ListKind, string> = {
  oneOffs: 'Spending is for this month only.',
  expenses: 'Bills repeat every month and carry over automatically.',
  incomes: 'Monthly income after tax, per person.',
};
const ADD_LABEL: Record<ListKind, string> = { oneOffs: '+ Add spending', expenses: '+ Add a bill', incomes: '+ Add income' };
/** What to do next when a list is empty. */
const EMPTY: Record<ListKind, string> = {
  oneOffs: 'No spending in {m} yet. Add what you buy to see where your money goes.',
  expenses: 'No bills yet. Add rent, electricity and anything else you pay every month, or tap one of the usual bills below.',
  incomes: 'Add your {m} income to see how much you can save.',
};

/** One line on the blue hero: label on the left, amount on the right. */
function HeroFigure({ label, value, first }: { label: string; value: string; first?: boolean }) {
  const { c } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 12,
        minHeight: 44,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: 'rgba(255,255,255,0.18)',
      }}
    >
      <T v="sub" color={c.onPineMuted}>
        {label}
      </T>
      <T v="amount" color="#fff">
        {value}
      </T>
    </View>
  );
}

export default function Budget() {
  const { c } = useTheme();
  const { data, currentMonth, addMonth, prefs } = useBudget();
  const openSheet = useAddSheet();
  const [month, setMonth] = useState(currentMonth);
  const [tab, setTab] = useState<ListKind>('oneOffs');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const marks = useMemo(() => {
    const out: Record<string, MonthMark> = {};
    for (const [key, rec] of Object.entries(data.months)) {
      const left = summarize(budgetRecord(prefs, rec)).leftover;
      out[key] = { text: formatEuroShort(left), color: left < 0 ? c.danger : c.save };
    }
    return out;
  }, [data.months, c, prefs]);
  const record = data.months[month];
  const today = new Date();
  const future = month > currentMonth;

  const people: string[] = [];
  record?.incomes.forEach((i) => !people.includes(i.name) && people.push(i.name));
  const fundsOn = hasFeature(prefs, 'sinkingFunds');
  const fundName = (id?: string) => (data.funds ?? []).find((f) => f.id === id)?.name;
  // Receipts inside a budget are shown under their bill, not as loose spending. Set-asides for
  // sinking funds have their own section under Bills; spending paid from a fund is listed but not counted.
  const list = record
    ? tab === 'oneOffs'
      ? [...looseSpending(record), ...fundSpending(record)]
      : tab === 'expenses' && fundsOn
        ? record.expenses.filter((e) => !e.fund)
        : [...record[tab]]
    : [];
  const inBudgets = record && tab === 'oneOffs' ? record.oneOffs.filter((o) => budgetOf(record, o)) : [];
  const tracked = record ? record.expenses.filter((e) => e.tracked) : [];
  const listTotal = record
    ? tab === 'expenses'
      ? list.reduce((t, e) => t + billCost(record, e), 0)
      : tab === 'oneOffs'
        ? sum(looseSpending(record))
        : sum(list)
    : 0;
  const setAside = fundsOn ? monthSetAside(record) : 0;
  const spendingSub = (item: LineItem) => {
    const parts = [item.date ? shortDate(item.date, today) : undefined];
    if (item.fromFund) parts.push(tr('Paid from {name}', { name: fundName(item.fromFund) ?? tr('a sinking fund') }));
    else if (item.fund) parts.push(tr('Into {name}', { name: fundName(item.fund) ?? tr('a sinking fund') }));
    return parts.filter(Boolean).join(' · ') || undefined;
  };
  const openBudget = (bill: LineItem) => router.push({ pathname: '/budget-receipts', params: { month, id: bill.id } });
  const offerTracking = record && tab === 'expenses' && !tracked.length ? record.expenses.find((e) => isBudgetName(e.name)) : undefined;
  if (tab === 'oneOffs') list.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  const s = record ? summarize(budgetRecord(prefs, record)) : null;
  const monthName = monthLabel(month).split(' ')[0];

  return (
    <Screen max={OVERVIEW_MAX}>
      <PageTitle es="Presupuesto" title={tr('Budget')} />
      <Columns
        narrowLeft
        left={
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <MonthButton month={month} onPress={() => setPickerOpen(true)} />
              </View>
              <IconButton icon="history" label={tr('History of all months')} onPress={() => setHistoryOpen(true)} />
            </View>

            {record ? (
              s ? (
                <Hero strip>
                  <T v="label" color={c.onPineMuted}>
                    {tr('Left to save in {m}', { m: monthName })}
                  </T>
                  {s.income === 0 ? (
                    <T v="h3" color="#fff" style={{ marginTop: 4 }}>
                      {tr('Add your {month} income to see how much you can save', { month: monthName })}
                    </T>
                  ) : (
                    <T v="big" color={s.leftover < 0 ? '#FFB4A2' : '#fff'} fit>
                      {formatEuro(s.leftover)}
                    </T>
                  )}
                  <View style={{ marginTop: 12, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 14, paddingHorizontal: 14 }}>
                    <HeroFigure label={tr('Income')} value={formatEuro(s.income)} first />
                    <HeroFigure label={tr('Bills')} value={`−${formatEuro(s.expenses - setAside)}`} />
                    {setAside > 0 && <HeroFigure label={tr('Sinking funds')} value={`−${formatEuro(setAside)}`} />}
                    <HeroFigure label={tr('Spending')} value={`−${formatEuro(s.oneOff)}`} />
                  </View>
                </Hero>
              ) : null
            ) : (
              <Card style={{ gap: 10, alignItems: 'stretch' }}>
                <T v="h3">{tr('Nothing for {m} yet', { m: monthLabel(month) })}</T>
                <T v="sub">
                  {tr(
                    future
                      ? 'This month hasn’t started yet. Pick this month or an earlier one to add to it.'
                      : 'Start it with the same incomes and bills as the nearest month, or from scratch.',
                  )}
                </T>
                {!future && (
                  <>
                    <PrimaryButton accent label={tr('Copy incomes and bills')} onPress={() => addMonth(month, 'copy')} />
                    <PrimaryButton ghost label={tr('Start empty')} onPress={() => addMonth(month, 'empty')} />
                  </>
                )}
              </Card>
            )}
          </>
        }
        right={
          record ? (
            <>
              <Seg options={TABS} value={tab} onChange={setTab} />
              <View
                style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, marginHorizontal: 2 }}
              >
                <T v="h3">{tr(TABS.find((t) => t.key === tab)!.label)}</T>
                <T
                  v="amount"
                  style={{ fontFamily: fonts.display, fontSize: 22 }}
                  accessibilityLabel={`${tr('Total')} ${formatEuro(listTotal)}`}
                >
                  {formatEuro(listTotal)}
                </T>
              </View>
              <T v="sub" style={{ marginHorizontal: 2 }}>
                {tr(HINT[tab])}
              </T>
              {inBudgets.length > 0 && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <T v="sub">{tr('Receipts in a budget are under Bills:')}</T>
                  {tracked.map((b) => (
                    <Pill key={b.id} label={`${b.name} · ${budgetProgress(record, b).receipts.length}`} onPress={() => openBudget(b)} />
                  ))}
                </View>
              )}
              {offerTracking && (
                <Card style={{ gap: 10 }}>
                  <T v="bold">{tr('Track {name} with receipts?', { name: offerTracking.name })}</T>
                  <T v="sub">{tr('Use the bill as your budget for the month, add each receipt to it and see what’s left.')}</T>
                  <OutlineButton
                    label={tr('Turn it on')}
                    onPress={() => openSheet({ kind: 'expenses', month, item: { ...offerTracking, tracked: true } })}
                  />
                </Card>
              )}
              {list.length === 0 && (
                <Card style={{ gap: 12 }}>
                  <T v="body">{tr(EMPTY[tab], { m: monthName })}</T>
                </Card>
              )}
              {list.length > 0 && (
                <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
                  {list.map((item, i) =>
                    tab === 'incomes' ? (
                      <Pressable
                        key={item.id}
                        onPress={() => openSheet({ kind: tab, month, item })}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 12,
                          minHeight: 64,
                          paddingVertical: 12,
                          borderTopWidth: i ? 1 : 0,
                          borderTopColor: c.divider,
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`${item.name}, ${formatEuro(item.amount)}, edit`}
                      >
                        <Avatar name={item.name} color={personColor(c, Math.max(0, people.indexOf(item.name))).solid} size={40} />
                        <T v="bold" style={{ flex: 1 }} numberOfLines={2}>
                          {item.name}
                        </T>
                        <T v="amount">{formatEuro(item.amount)}</T>
                      </Pressable>
                    ) : tab === 'expenses' && item.tracked ? (
                      <BudgetRow key={item.id} record={record} bill={item} first={i === 0} onPress={() => openBudget(item)} />
                    ) : (
                      <ItemRow
                        key={item.id}
                        item={item}
                        people={people}
                        showPayer={partnerOn(prefs, record)}
                        first={i === 0}
                        sub={tab === 'oneOffs' ? spendingSub(item) : undefined}
                        onPress={() => openSheet({ kind: tab, month, item })}
                      />
                    ),
                  )}
                </Card>
              )}
              {list.length > 0 && (
                <T v="sub" style={{ textAlign: 'center' }}>
                  {tr(Platform.OS === 'web' ? 'Click an item to edit or delete it' : 'Tap an item to edit or delete it')}
                </T>
              )}
              {list.length === 0 ? (
                <PrimaryButton accent label={tr(ADD_LABEL[tab])} onPress={() => openSheet({ kind: tab, month })} />
              ) : (
                <OutlineButton label={tr(ADD_LABEL[tab])} onPress={() => openSheet({ kind: tab, month })} />
              )}
              {tab === 'expenses' &&
                (() => {
                  const missing = DEFAULT_BILLS.filter((b) => !record[tab].some((e) => e.name.toLowerCase() === tr(b.name).toLowerCase()));
                  if (!missing.length) return null;
                  return (
                    <View style={{ gap: 8 }}>
                      <T v="label" style={{ marginHorizontal: 2 }}>
                        {tr('Usual bills')}
                      </T>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        {missing.map((b) => (
                          <Pill
                            key={b.name}
                            label={`+ ${tr(b.name)}`}
                            onPress={() =>
                              openSheet({
                                kind: 'expenses',
                                month,
                                template: {
                                  name: tr(b.name),
                                  category: b.category,
                                  deductiblePercent: b.businessPercent,
                                  ivaRate: b.businessPercent ? b.ivaRate : undefined,
                                  tracked: b.tracked,
                                },
                              })
                            }
                          />
                        ))}
                      </View>
                    </View>
                  );
                })()}
              {tab === 'expenses' && <FundsSection month={month} />}
            </>
          ) : null
        }
      />

      <MonthSheet
        visible={pickerOpen}
        selected={month}
        currentMonth={currentMonth}
        marks={marks}
        onPick={(m) => {
          setMonth(m);
          setPickerOpen(false);
        }}
        onClose={() => setPickerOpen(false)}
        footer={
          <T v="sub" style={{ textAlign: 'center' }}>
            {tr('Amounts show what was left to save that month.')}
          </T>
        }
      />

      <HistorySheet
        visible={historyOpen}
        selected={month}
        onPick={(m) => {
          setMonth(m);
          setHistoryOpen(false);
        }}
        onClose={() => setHistoryOpen(false)}
      />
    </Screen>
  );
}

/** A bill tracked with receipts: spent of budget, a bar, and what's left. Opens its receipts. */
function BudgetRow({ record, bill, first, onPress }: { record: MonthRecord; bill: LineItem; first?: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const p = budgetProgress(record, bill);
  const over = p.left < 0;
  const n = p.receipts.length;
  return (
    <Pressable
      onPress={onPress}
      style={{ gap: 8, minHeight: 64, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: c.divider }}
      accessibilityRole="button"
      accessibilityLabel={tr('{name} budget: {spent} spent of {budget}, {left}. Open receipts', {
        name: bill.name,
        spent: formatEuro(p.spent),
        budget: formatEuro(p.budget),
        left: over ? tr('{x} over', { x: formatEuro(-p.left) }) : tr('{x} left', { x: formatEuro(p.left) }),
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <CategoryIcon id={bill.category ?? 'food'} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <T v="bold" numberOfLines={2}>
            {bill.name}
          </T>
          <View style={{ flexDirection: 'row' }}>
            <Chip label={tr(n === 1 ? 'Budget · 1 receipt' : 'Budget · {n} receipts', { n })} color={c.selected} bg={c.selectedBg} />
          </View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T v="amount">{formatEuro(p.spent)}</T>
          <T v="sub">{tr('of {x}', { x: formatEuro(p.budget) })}</T>
        </View>
        <Icon name="chevronRight" color={c.muted} size={18} />
      </View>
      <View style={{ marginLeft: 56, gap: 4 }}>
        <BudgetBar spent={p.spent} budget={p.budget} />
        <T v="bold" style={{ fontSize: 16 }} color={over ? c.danger : c.save}>
          {over ? tr('{x} over', { x: formatEuro(-p.left) }) : tr('{x} left', { x: formatEuro(p.left) })}
        </T>
      </View>
    </Pressable>
  );
}

/** Every month with what was saved, plus the running total. Pick one, or delete it. */
function HistorySheet({
  visible,
  selected,
  onPick,
  onClose,
}: {
  visible: boolean;
  selected: string;
  onPick: (m: string) => void;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { data, currentMonth, deleteMonth, replaceData, prefs } = useBudget();
  const rows = history(budgetData(prefs, data));
  const total = rows.length ? rows[0].cumulativeSavings : 0;
  const best = Math.max(1, ...rows.map((r) => Math.abs(r.leftover)));
  const earliest = rows.length ? rows[rows.length - 1].month : currentMonth;

  const remove = (m: string) => {
    const before = data;
    deleteMonth(m);
    toast(tr(m === currentMonth ? '{m} cleared' : '{m} deleted', { m: monthLabel(m) }), () => replaceData(before));
    if (m === selected) onPick(currentMonth);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: SHEET_BACKDROP }} onPress={onClose} accessibilityLabel={tr('Close')} />
      <View
        style={{
          maxHeight: '82%',
          backgroundColor: c.page,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          paddingTop: 10,
          paddingBottom: insets.bottom + 16,
        }}
      >
        <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: c.line, marginBottom: 10 }} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T v="title" style={{ fontSize: 28, lineHeight: 34 }}>
              {tr('History')}
            </T>
            <CloseButton onPress={onClose} />
          </View>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={{ flex: 1 }}>
              <T v="label">{tr('Saved in total')}</T>
              <T style={{ fontFamily: fonts.display, fontSize: 28, fontVariant: ['tabular-nums'] }} color={total < 0 ? c.danger : c.save}>
                {formatEuro(total)}
              </T>
              <T v="sub">{tr(rows.length === 1 ? 'Over 1 month' : 'Over {n} months', { n: rows.length })}</T>
            </View>
            <Ring size={56} track={c.line} parts={[[Math.max(total, 0), c.save]]} />
          </Card>
          <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
            {rows.map((r, i) => {
              const on = r.month === selected;
              return (
                <View
                  key={r.month}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    paddingVertical: 12,
                    borderTopWidth: i ? 1 : 0,
                    borderTopColor: c.divider,
                  }}
                >
                  <Pressable
                    onPress={() => onPick(r.month)}
                    style={[
                      { flex: 1, gap: 6, borderRadius: 12, padding: 8, borderWidth: 2, borderColor: on ? c.selected : 'transparent' },
                      on && { backgroundColor: c.selectedBg },
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <T v="bold" style={{ fontFamily: on ? fonts.bodyBold : fonts.bodySemi }}>
                        {monthLabel(r.month)}
                      </T>
                      <T v="amount" color={r.leftover < 0 ? c.danger : c.ink}>
                        {formatEuro(r.leftover)}
                      </T>
                    </View>
                    <View style={{ height: 8, borderRadius: 9, backgroundColor: c.divider, overflow: 'hidden' }}>
                      <View
                        style={{
                          width: `${(Math.abs(r.leftover) / best) * 100}%`,
                          height: '100%',
                          borderRadius: 9,
                          backgroundColor: r.leftover < 0 ? c.danger : c.save,
                        }}
                      />
                    </View>
                    <T v="sub">
                      {tr('In {i} · bills {b} · spending {s}', {
                        i: formatEuro(r.income),
                        b: formatEuro(r.expenses),
                        s: formatEuro(r.oneOff),
                      })}
                    </T>
                  </Pressable>
                  <Pressable
                    onPress={() => remove(r.month)}
                    style={({ pressed }) => [
                      { width: TAP_MIN, height: TAP_MIN, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
                      pressed && { backgroundColor: c.divider },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={tr('Delete {m}', { m: monthLabel(r.month) })}
                  >
                    <Icon name="trash" color={c.muted} size={20} />
                  </Pressable>
                </View>
              );
            })}
          </Card>
          <OutlineButton
            label={tr('+ Add {m}', { m: monthLabel(shiftMonth(earliest, -1)) })}
            onPress={() => onPick(shiftMonth(earliest, -1))}
          />
          <T v="sub" style={{ textAlign: 'center' }}>
            {tr('To go further back, tap the month at the top and pick any year.')}
          </T>
        </ScrollView>
      </View>
    </Modal>
  );
}
