import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { BudgetBar } from '../features/BudgetBar';
import { syncSetAside, taxPotEstimate } from '../features/Funds';
import { tr } from '../i18n';
import { LineItem, monthLabel, newId, upsertItem } from '../lib/budget';
import { FundEntry, SinkingFund, fundEntries, fundStatus, setAsideLine } from '../lib/funds';
import { formatEuro } from '../lib/money';
import { hasFeature } from '../lib/premium';
import { upsert } from '../state/records';
import { useBudget } from '../state/BudgetContext';
import { AmountField, Field } from '../ui/fields';
import { Icon } from '../ui/Icon';
import { Card, Hero, IconButton, OutlineButton, PrimaryButton, Screen, T } from '../ui/kit';
import { useToast } from '../ui/Toast';
import { useTheme } from '../ui/theme';

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** One sinking fund: what's in it, whether it's on track, paying from it and its history. */
export default function FundScreen() {
  const { c } = useTheme();
  const toast = useToast();
  const params = useLocalSearchParams<{ id?: string }>();
  const { data, currentMonth, replaceData, prefs, tax } = useBudget();
  const fund = (data.funds ?? []).find((f) => f.id === params.id);
  const [form, setForm] = useState<null | 'pay' | 'extra'>(null);
  const [amount, setAmount] = useState<number | null>(null);

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <IconButton icon="chevronLeft" label={tr('Back')} onPress={() => router.back()} />
      <T v="title" style={{ flex: 1, fontSize: 28, lineHeight: 34 }} numberOfLines={2}>
        {fund?.name ?? tr('Sinking funds')}
      </T>
      {fund && <IconButton icon="edit" label={tr('Edit sinking fund')} onPress={() => router.push({ pathname: '/fund-edit', params: { id: fund.id } })} />}
    </View>
  );

  if (!fund || !hasFeature(prefs, 'sinkingFunds'))
    return (
      <Screen>
        {header}
        <Card>
          <T v="body">{fund ? tr('Sinking funds are part of Cuenta Pro.') : tr('This fund isn’t there any more. It may have been deleted.')}</T>
        </Card>
      </Screen>
    );

  const s = fundStatus(data, fund, currentMonth);
  const taxPot = fund.tax ? taxPotEstimate(data, tax, new Date()) : undefined;
  const entries = fundEntries(data, fund.id).reverse();
  const repeatText = fund.repeat === 'yearly' ? tr('Repeats every year.') : fund.repeat === 'quarterly' ? tr('Repeats every quarter.') : '';

  const touch = (f: SinkingFund) => ({ ...f, updatedAt: new Date().toISOString() });

  const fixMonthly = () => {
    const line = setAsideLine(data.months[currentMonth], fund.id);
    if (!line) return replaceData((d) => syncSetAside(d, fund, currentMonth));
    replaceData((d) => upsertItem(d, currentMonth, 'expenses', { ...line, amount: s.needed }));
    toast(tr('Now {x} a month', { x: formatEuro(s.needed) }));
  };

  const submit = () => {
    if (!amount || amount <= 0) return toast(tr('Enter an amount'));
    const item: LineItem = { id: newId(), name: fund.name, amount, category: fund.category, date: todayIso() };
    if (fund.paidFrom) item.paidFrom = fund.paidFrom;
    const before = data;
    if (form === 'pay') {
      item.fromFund = fund.id;
      replaceData((d) => {
        let next = upsertItem(d, currentMonth, 'oneOffs', item);
        // A one-time fund is done once it's paid: it stops setting money aside from next month.
        if (fund.repeat === 'once') next = upsert(next, 'funds', touch({ ...fund, closed: true }));
        return next;
      });
      toast(tr('Paid {x} from {name}', { x: formatEuro(amount), name: fund.name }), () => replaceData(before));
    } else {
      item.fund = fund.id;
      replaceData((d) => upsertItem(d, currentMonth, 'oneOffs', item));
      toast(tr('Added {x} to {name}', { x: formatEuro(amount), name: fund.name }), () => replaceData(before));
    }
    setForm(null);
    setAmount(null);
  };

  const open = (f: 'pay' | 'extra') => {
    setForm(f);
    setAmount(f === 'pay' ? Math.max(0, Math.min(s.saved, fund.target)) || null : null);
  };

  return (
    <Screen>
      {header}
      <Hero strip>
        <T v="label" color={c.onPineMuted}>
          {tr('Saved so far')}
        </T>
        <T v="big" color={s.saved < 0 ? '#FFB4A2' : '#fff'} fit>
          {formatEuro(s.saved)}
        </T>
        <View style={{ marginTop: 10, marginBottom: 6 }}>
          <BudgetBar spent={Math.min(Math.max(s.saved, 0), fund.target)} budget={fund.target} onHero />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <T v="sub" color={c.onPineMuted}>
            {tr('{x} a month', { x: formatEuro(s.setAside) })}
          </T>
          <T v="sub" color={c.onPineMuted}>
            {fund.closed ? tr('Paid off') : tr('{x} by {m}', { x: formatEuro(fund.target), m: monthLabel(s.due) })}
          </T>
        </View>
      </Hero>

      {!fund.closed && (
        <Card style={{ gap: 8, backgroundColor: s.state === 'behind' ? c.accentSoft : c.saveSoft }}>
          {s.state === 'behind' ? (
            <>
              <T v="bold">{tr('A little behind.')}</T>
              <T v="sub">
                {tr('To have {x} by {m}, set aside {y} a month instead of {z}.', {
                  x: formatEuro(fund.target),
                  m: monthLabel(s.due),
                  y: formatEuro(s.needed),
                  z: formatEuro(s.setAside),
                })}
              </T>
              <OutlineButton label={tr('Set aside {x} a month', { x: formatEuro(s.needed) })} onPress={fixMonthly} />
            </>
          ) : s.state === 'ready' ? (
            <T v="body">
              <T v="bold">{tr('Ready.')}</T> {tr('The money is there for {m}.', { m: monthLabel(s.due) })} {repeatText}
            </T>
          ) : (
            <T v="body">
              <T v="bold">{tr('On track.')}</T>{' '}
              {tr('Keep {x} a month and it’s ready in {m}.', { x: formatEuro(s.setAside), m: monthLabel(s.due) })} {repeatText}
            </T>
          )}
        </Card>
      )}

      {taxPot && taxPot.amount !== fund.target && (
        <Card style={{ gap: 8 }}>
          <T v="sub">
            {tr('This quarter the Tax tab expects {x} for Modelo 130 and 303, filed in {m}.', { x: formatEuro(taxPot.amount), m: monthLabel(taxPot.due) })}
          </T>
          <OutlineButton
            label={tr('Use {x} as the cost', { x: formatEuro(taxPot.amount) })}
            onPress={() => {
              const next = touch({ ...fund, target: taxPot.amount });
              replaceData((d) => syncSetAside(upsert(d, 'funds', next), next, currentMonth));
            }}
          />
        </Card>
      )}

      {form ? (
        <Card style={{ gap: 12 }}>
          <T v="h3">{form === 'pay' ? tr('Pay from this fund') : tr('Add extra money')}</T>
          <T v="sub">
            {form === 'pay'
              ? tr('It’s added to your spending for {m}, but comes out of the fund, so it doesn’t count against the month.', { m: monthLabel(currentMonth) })
              : tr('Extra money put in counts as spending in {m}.', { m: monthLabel(currentMonth) })}
          </T>
          <Field label={tr('Amount')}>
            <AmountField value={amount} onChange={setAmount} label={tr('Amount')} />
          </Field>
          <PrimaryButton label={form === 'pay' ? tr('Pay {x} from the fund', { x: formatEuro(amount ?? 0) }) : tr('Add {x}', { x: formatEuro(amount ?? 0) })} onPress={submit} />
          <PrimaryButton ghost label={tr('Cancel')} onPress={() => setForm(null)} />
        </Card>
      ) : (
        <>
          <PrimaryButton accent label={tr('Pay from this fund')} onPress={() => open('pay')} />
          {!fund.closed && <OutlineButton label={tr('Add extra money')} onPress={() => open('extra')} />}
        </>
      )}

      <T v="h3" style={{ marginTop: 4 }}>
        {tr('History')}
      </T>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        {entries.map((e, i) => (
          <HistoryRow key={`${e.month}-${e.item.id}`} entry={e} first={i === 0} />
        ))}
        {fund.opening > 0 && (
          <Row first={!entries.length} title={tr('Already saved')} sub={tr('When you started')} amount={fund.opening} />
        )}
        {!entries.length && !fund.opening && (
          <View style={{ paddingVertical: 14 }}>
            <T v="sub">{tr('Nothing yet.')}</T>
          </View>
        )}
      </Card>
    </Screen>
  );
}

function HistoryRow({ entry, first }: { entry: FundEntry; first?: boolean }) {
  const title = entry.kind === 'setAside' ? tr('Set aside') : entry.kind === 'extra' ? tr('Extra money') : tr('Paid from the fund');
  const day = entry.kind !== 'setAside' && entry.item.date?.startsWith(entry.month) ? `${Number(entry.item.date.slice(8, 10))} ` : '';
  const sub = day + monthLabel(entry.month);
  return <Row first={first} title={title} sub={sub} amount={entry.kind === 'paid' ? -entry.item.amount : entry.item.amount} />;
}

function Row({ title, sub, amount, first }: { title: string; sub: string; amount: number; first?: boolean }) {
  const { c } = useTheme();
  const out = amount < 0;
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderTopColor: c.divider }}
      accessible
      accessibilityLabel={`${title}, ${sub}, ${out ? '−' : '+'}${formatEuro(Math.abs(amount))}`}
    >
      <View
        style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: out ? c.accentSoft : c.selectedBg, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name={out ? 'share' : 'plus'} color={out ? c.accent : c.selected} size={18} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T v="bold">{title}</T>
        <T v="sub">{sub}</T>
      </View>
      <T v="amount" color={out ? c.accent : c.ink}>
        {out ? '−' : '+'}
        {formatEuro(Math.abs(amount))}
      </T>
    </View>
  );
}
