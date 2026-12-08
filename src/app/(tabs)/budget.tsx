import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAddSheet } from '../../features/AddSheet';
import { ItemRow, shortDate } from '../../features/ItemRow';
import { tr } from '../../i18n';
import { DEFAULT_BILLS } from '../../lib/onboarding';
import { ListKind, budgetData, budgetRecord, history, partnerOn, monthLabel, shiftMonth, sum, summarize } from '../../lib/budget';
import { formatEuro, formatEuroShort } from '../../lib/money';
import { useBudget } from '../../state/BudgetContext';
import { Icon } from '../../ui/Icon';
import { MonthButton, MonthMark, MonthSheet } from '../../ui/MonthGrid';
import { Avatar, Card, OutlineButton, Pill, PrimaryButton, Ring, Screen, Seg, T } from '../../ui/kit';
import { useToast } from '../../ui/Toast';
import { cardShadow, fonts, personColor, useTheme } from '../../ui/theme';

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
  const list = record ? [...record[tab]] : [];
  if (tab === 'oneOffs') list.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  const s = record ? summarize(budgetRecord(prefs, record)) : null;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T v="title">{tr('Budget')}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <MonthButton compact month={month} onPress={() => setPickerOpen(true)} />
          <Pressable
            onPress={() => setHistoryOpen(true)}
            hitSlop={6}
            style={[{ backgroundColor: c.card, borderRadius: 99, padding: 9 }, cardShadow(c)]}
            accessibilityRole="button"
            accessibilityLabel={tr('History of all months')}
          >
            <Icon name="history" color={c.ink} size={16} />
          </Pressable>
        </View>
      </View>

      {!record ? (
        <Card style={{ gap: 10, alignItems: 'stretch' }}>
          <T v="h3">Nothing for {monthLabel(month)} yet</T>
          <T v="sub">
            {future ? 'This month hasn’t started.' : 'Start it with the same incomes and bills as the nearest month, or from scratch.'}
          </T>
          {!future && (
            <>
              <PrimaryButton label={tr('Copy incomes and bills')} onPress={() => addMonth(month, 'copy')} />
              <PrimaryButton ghost label={tr('Start empty')} onPress={() => addMonth(month, 'empty')} />
            </>
          )}
        </Card>
      ) : (
        <>
          <Seg options={TABS} value={tab} onChange={setTab} />
          <View
            style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 4, marginHorizontal: 2 }}
          >
            <T v="label">{tr('Total')}</T>
            <T v="amount" style={{ fontSize: 20 }}>
              {formatEuro(sum(record[tab]))}
            </T>
          </View>
          <T v="sub" style={{ marginHorizontal: 2 }}>
            {tr(HINT[tab])}
          </T>
          {list.length > 0 && (
            <Card style={{ paddingVertical: 6, paddingHorizontal: 14 }}>
              {list.map((item, i) =>
                tab === 'incomes' ? (
                  <Pressable
                    key={item.id}
                    onPress={() => openSheet({ kind: tab, month, item })}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 11,
                      paddingVertical: 12,
                      borderTopWidth: i ? 1 : 0,
                      borderTopColor: c.line,
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.name}, ${formatEuro(item.amount)}, edit`}
                  >
                    <Avatar name={item.name} color={personColor(c, Math.max(0, people.indexOf(item.name))).solid} size={34} />
                    <T v="bold" style={{ flex: 1, fontSize: 14 }} numberOfLines={1}>
                      {item.name}
                    </T>
                    <T v="amount">{formatEuro(item.amount)}</T>
                  </Pressable>
                ) : (
                  <ItemRow
                    key={item.id}
                    item={item}
                    people={people}
                    showPayer={partnerOn(prefs, record)}
                    first={i === 0}
                    sub={tab === 'oneOffs' && item.date ? shortDate(item.date, today) : undefined}
                    onPress={() => openSheet({ kind: tab, month, item })}
                  />
                ),
              )}
            </Card>
          )}
          {list.length > 0 && (
            <T v="sub" style={{ textAlign: 'center' }}>
              {tr('Tap an item to edit or delete it')}
            </T>
          )}
          <OutlineButton label={tr(ADD_LABEL[tab])} onPress={() => openSheet({ kind: tab, month })} />
          {tab === 'expenses' && (() => {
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
                          template: { name: tr(b.name), category: b.category, deductiblePercent: b.businessPercent, ivaRate: b.businessPercent ? b.ivaRate : undefined },
                        })
                      }
                    />
                  ))}
                </View>
              </View>
            );
          })()}
          {s && (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: 2, marginTop: 4 }}>
              <T v="sub">{tr('Left to save in {m}', { m: monthLabel(month).split(' ')[0] })}</T>
              <T v="bold" color={s.leftover < 0 ? c.danger : c.save}>
                {formatEuro(s.leftover)}
              </T>
            </View>
          )}
        </>
      )}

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
          <T v="sub" style={{ textAlign: 'center', fontSize: 12 }}>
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
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(8,20,18,0.45)' }} onPress={onClose} accessibilityLabel={tr('Close')} />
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
            <T v="title" style={{ fontSize: 24 }}>
              {tr('History')}
            </T>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={tr('Close')}>
              <Icon name="close" color={c.muted} size={22} />
            </Pressable>
          </View>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={{ flex: 1 }}>
              <T v="label">{tr('Saved in total')}</T>
              <T style={{ fontFamily: fonts.display, fontSize: 26, letterSpacing: -0.6 }} color={total < 0 ? c.danger : c.save}>
                {formatEuro(total)}
              </T>
              <T v="sub">
                {tr(rows.length === 1 ? 'Over 1 month' : 'Over {n} months', { n: rows.length })}
              </T>
            </View>
            <Ring size={56} track={c.line} parts={[[Math.max(total, 0), c.save]]} />
          </Card>
          <Card style={{ paddingVertical: 6, paddingHorizontal: 14 }}>
            {rows.map((r, i) => {
              const on = r.month === selected;
              return (
                <View
                  key={r.month}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    paddingVertical: 11,
                    borderTopWidth: i ? 1 : 0,
                    borderTopColor: c.line,
                  }}
                >
                  <Pressable onPress={() => onPick(r.month)} style={{ flex: 1, gap: 6 }} accessibilityRole="button">
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <T v="bold" style={{ fontSize: 14 }} color={on ? c.accent : c.ink}>
                        {monthLabel(r.month)}
                      </T>
                      <T v="amount" style={{ fontSize: 14 }} color={r.leftover < 0 ? c.danger : c.ink}>
                        {formatEuro(r.leftover)}
                      </T>
                    </View>
                    <View style={{ height: 6, borderRadius: 9, backgroundColor: c.line, overflow: 'hidden' }}>
                      <View
                        style={{
                          width: `${(Math.abs(r.leftover) / best) * 100}%`,
                          height: '100%',
                          borderRadius: 9,
                          backgroundColor: r.leftover < 0 ? c.danger : c.save,
                        }}
                      />
                    </View>
                    <T v="sub" style={{ fontSize: 12 }}>
                      {tr('In {i} · bills {b} · spending {s}', { i: formatEuro(r.income), b: formatEuro(r.expenses), s: formatEuro(r.oneOff) })}
                    </T>
                  </Pressable>
                  <Pressable
                    onPress={() => remove(r.month)}
                    hitSlop={8}
                    style={{ padding: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${monthLabel(r.month)}`}
                  >
                    <Icon name="trash" color={c.muted} size={18} />
                  </Pressable>
                </View>
              );
            })}
          </Card>
          <OutlineButton label={`+ Add ${monthLabel(shiftMonth(earliest, -1))}`} onPress={() => onPick(shiftMonth(earliest, -1))} />
          <T v="sub" style={{ textAlign: 'center' }}>
            {tr('To go further back, tap the month at the top and pick any year.')}
          </T>
        </ScrollView>
      </View>
    </Modal>
  );
}
