import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { tr } from '../i18n';
import { BudgetData, LineItem, monthLabel, newId, upsertItem } from '../lib/budget';
import { SinkingFund, fundStatus, monthSetAside, setAsideLine } from '../lib/funds';
import { Cents, formatEuro } from '../lib/money';
import { deadlineFor } from '../lib/tax/deadlines';
import { computeModelo303 } from '../lib/tax/modelo303';
import { TaxSettings, blockers, defaultPeriod, trackQuarter } from '../lib/tax/tracker';
import { PREMIUM_FEATURES, hasFeature } from '../lib/premium';
import { useBudget } from '../state/BudgetContext';
import { Icon } from '../ui/Icon';
import { Card, CategoryIcon, OutlineButton, T, pressedStyle } from '../ui/kit';
import { cardShadow, radius, useTheme } from '../ui/theme';
import { BudgetBar } from './BudgetBar';

export const openFund = (id: string) => router.push({ pathname: '/fund', params: { id } });
export const newFund = () => router.push('/fund-edit');

/** "Jun 2027" or "Junio 2027" */
const dueLabel = (month: string) => monthLabel(month);

/** The status line under a fund: on track, behind, ready or paid. */
export function fundStatusText(data: BudgetData, fund: SinkingFund, month: string): { text: string; tone: 'good' | 'bad' | 'plain' } {
  const s = fundStatus(data, fund, month);
  const saved = tr('{x} saved', { x: formatEuro(s.saved) });
  if (s.state === 'paid') return { text: tr('Paid · {x} left in it', { x: formatEuro(s.saved) }), tone: 'plain' };
  if (s.state === 'ready') return { text: `${saved} · ${tr('ready')}`, tone: 'good' };
  if (s.state === 'behind') return { text: `${saved} · ${tr('{x} a month short', { x: formatEuro(s.short) })}`, tone: 'bad' };
  return { text: `${saved} · ${tr('on track')}`, tone: 'good' };
}

/** One fund: name, due month and cost, this month's set-aside, a bar and its status. */
export function FundRow({ fund, month, first }: { fund: SinkingFund; month: string; first?: boolean }) {
  const { c } = useTheme();
  const { data } = useBudget();
  const s = fundStatus(data, fund, month);
  const status = fundStatusText(data, fund, month);
  const sub = fund.closed ? tr('Paid off') : tr('Due {m} · {x}', { m: dueLabel(s.due), x: formatEuro(fund.target) });
  return (
    <Pressable
      onPress={() => openFund(fund.id)}
      style={({ pressed }) => [{ gap: 8, minHeight: 64, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: c.divider }, pressed && { opacity: 0.8 }]}
      accessibilityRole="button"
      accessibilityLabel={`${fund.name}. ${sub}. ${tr('{x} a month', { x: formatEuro(s.setAside) })}. ${status.text}`}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <CategoryIcon id={fund.category ?? 'other'} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T v="bold" numberOfLines={2}>
            {fund.name}
          </T>
          <T v="sub">{sub}</T>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T v="amount">{formatEuro(s.setAside)}</T>
          <T v="sub">{tr('a month')}</T>
        </View>
        <Icon name="chevronRight" color={c.muted} size={18} />
      </View>
      <View style={{ marginLeft: 50, gap: 4 }}>
        <BudgetBar spent={Math.min(Math.max(s.saved, 0), fund.target)} budget={fund.target} />
        <T v="bold" style={{ fontSize: 15 }} color={status.tone === 'bad' ? c.danger : status.tone === 'good' ? c.save : c.muted}>
          {status.text}
        </T>
      </View>
    </Pressable>
  );
}

/** Budget tab, Bills: the sinking funds, what they take each month, and a way to add one. Premium. */
export function FundsSection({ month }: { month: string }) {
  const { c } = useTheme();
  const { data, prefs } = useBudget();
  const funds = (data.funds ?? []).filter((f) => !f.closed || data.months[month]?.expenses.some((e) => e.fund === f.id));
  const premium = hasFeature(prefs, 'sinkingFunds');
  if (!premium) return <FundsTeaser />;
  const total = monthSetAside(data.months[month]);
  return (
    <View style={{ gap: 10, marginTop: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginHorizontal: 2 }}>
        <T v="h3">{tr('Sinking funds')}</T>
        {funds.length > 0 && <T v="amount">{tr('{x} a month', { x: formatEuro(total) })}</T>}
      </View>
      {funds.length === 0 ? (
        <Card style={{ gap: 6 }}>
          <T v="body">{tr('Put a little aside each month for costs you know are coming, like car insurance, IBI or Christmas.')}</T>
          <T v="sub">{tr('What you set aside counts as a bill, and paying the cost later comes out of the fund, not that month.')}</T>
        </Card>
      ) : (
        <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
          {funds.map((f, i) => (
            <FundRow key={f.id} fund={f} month={month} first={i === 0} />
          ))}
        </Card>
      )}
      <OutlineButton label={tr('+ Add a sinking fund')} onPress={newFund} />
    </View>
  );
}

/** Free plan: what sinking funds are, marked as Premium. */
function FundsTeaser() {
  const { c } = useTheme();
  const f = PREMIUM_FEATURES.sinkingFunds;
  return (
    <View style={{ backgroundColor: c.card, borderRadius: radius.lg, padding: 16, gap: 8, marginTop: 8, ...cardShadow(c) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="lock" color={c.muted} size={18} />
        <T v="h3" style={{ flex: 1 }}>
          {tr(f.title)}
        </T>
        <View style={{ backgroundColor: c.selectedBg, borderRadius: 99, paddingVertical: 3, paddingHorizontal: 10 }}>
          <T v="bold" color={c.selected} style={{ fontSize: 14 }}>
            Pro
          </T>
        </View>
      </View>
      <T v="body">{tr(f.blurb)}</T>
      <T v="sub">{tr('Part of Cuenta Pro.')}</T>
    </View>
  );
}

/** Home and web Overview: funds at a glance. Hidden on the free plan and when there are none. */
export function FundsCard({ month }: { month: string }) {
  const { c } = useTheme();
  const { data, prefs } = useBudget();
  const funds = (data.funds ?? []).filter((f) => !f.closed);
  if (!hasFeature(prefs, 'sinkingFunds') || !funds.length) return null;
  const total = monthSetAside(data.months[month]);
  const saved = funds.reduce((t, f) => t + fundStatus(data, f, month).saved, 0);
  const next = funds.map((f) => ({ f, s: fundStatus(data, f, month) })).sort((a, b) => a.s.due.localeCompare(b.s.due))[0];
  return (
    <Pressable
      onPress={() => router.navigate('/budget')}
      style={({ pressed }) => [{ backgroundColor: c.card, borderRadius: radius.lg, padding: 20, gap: 10 }, cardShadow(c), pressed && pressedStyle]}
      accessibilityRole="button"
      accessibilityLabel={`${tr('Sinking funds')}: ${tr('{x} saved', { x: formatEuro(saved) })}, ${tr('{x} a month', { x: formatEuro(total) })}`}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <T v="h3">{tr('Sinking funds')}</T>
        <T v="amount">{formatEuro(saved)}</T>
      </View>
      <T v="sub">
        {tr(funds.length === 1 ? '{x} a month into 1 fund' : '{x} a month across {n} funds', { x: formatEuro(total), n: funds.length })}
      </T>
      {next && (
        <T v="body">
          {tr('Next: {name}, {m}', { name: next.f.name, m: dueLabel(next.s.due) })}
        </T>
      )}
    </Pressable>
  );
}

/**
 * What the Tax tab expects for this quarter (Modelo 130 + 303 to pay) and the month it's filed in.
 * Undefined when the tax setup isn't done or the estimate can't be worked out.
 */
export function taxPotEstimate(data: BudgetData, tax: TaxSettings, today: Date): { amount: Cents; due: string } | undefined {
  try {
    const period = defaultPeriod(today);
    const due = deadlineFor(period.year, period.quarter).opens.slice(0, 7);
    const taxReady = (!!tax.autonomoIncome || tax.incomeFrom === 'invoices') && blockers(tax, period.year).length === 0;
    const m130 = taxReady ? trackQuarter(data, tax, period.year, period.quarter, today).result.toPay : 0;
    const m303 =
      (taxReady || (data.invoices ?? []).length > 0) && (tax.ivaRegime ?? 'general') === 'general'
        ? computeModelo303(data, period.year, period.quarter, tax.ivaCarryIn ?? 0).toPay
        : 0;
    if (!taxReady && !m303) return undefined;
    return { amount: Math.max(0, m130) + Math.max(0, m303), due };
  } catch {
    return undefined;
  }
}

/**
 * Put this month's set-aside bill in line with the fund: same name, category and payer, and the
 * amount it needs from now on. A paid one-time fund has no set-aside.
 */
export function syncSetAside(d: BudgetData, fund: SinkingFund, month: string): BudgetData {
  const line = setAsideLine(d.months[month], fund.id);
  if (fund.closed) {
    if (!line) return d;
    const rec = d.months[month];
    return { ...d, months: { ...d.months, [month]: { ...rec, expenses: rec.expenses.filter((e) => e.id !== line.id) } } };
  }
  // Work out the amount without this month's set-aside, then put it in.
  const without = line
    ? { ...d, months: { ...d.months, [month]: { ...d.months[month], expenses: d.months[month].expenses.filter((e) => e.id !== line.id) } } }
    : d;
  const amount = fundStatus(without, fund, month).needed;
  const item: LineItem = { id: line?.id ?? newId(), name: fund.name, amount, category: fund.category, fund: fund.id };
  if (fund.paidFrom) item.paidFrom = fund.paidFrom;
  return upsertItem(d, month, 'expenses', item);
}
