import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { syncSetAside, taxPotEstimate } from '../features/Funds';
import { tr } from '../i18n';
import { monthLabel, newId, partnerOn, shiftMonth } from '../lib/budget';
import { FUND_TEMPLATES, FundRepeat, SinkingFund, fundStatus, monthlyNeeded, monthsToSave, nextMonthNumbered } from '../lib/funds';
import { formatEuro } from '../lib/money';
import { hasFeature } from '../lib/premium';
import { remove, upsert } from '../state/records';
import { useBudget } from '../state/BudgetContext';
import { AmountField, Choice, Field, TextField } from '../ui/fields';
import { Card, IconButton, Pill, PrimaryButton, Screen, Seg, T } from '../ui/kit';
import { MonthButton, MonthSheet } from '../ui/MonthGrid';
import { useToast } from '../ui/Toast';
import { useTheme } from '../ui/theme';

const REPEATS: { key: FundRepeat; label: string }[] = [
  { key: 'once', label: 'Once' },
  { key: 'yearly', label: 'Every year' },
  { key: 'quarterly', label: 'Quarterly' },
];

/** New or edit a sinking fund. */
export default function FundEdit() {
  const { c } = useTheme();
  const toast = useToast();
  const params = useLocalSearchParams<{ id?: string }>();
  const { data, currentMonth, replaceData, prefs, tax } = useBudget();
  const existing = (data.funds ?? []).find((f) => f.id === params.id);
  const record = data.months[currentMonth];
  const people = useMemo(() => [...new Set((record?.incomes ?? []).map((i) => i.name))], [record]);
  const showPayer = partnerOn(prefs, record) && people.length > 1;
  const taxPot = useMemo(() => taxPotEstimate(data, tax, new Date()), [data, tax]);

  const [name, setName] = useState(existing?.name ?? '');
  const [target, setTarget] = useState<number | null>(existing?.target ?? null);
  const [due, setDue] = useState(existing?.due ?? shiftMonth(currentMonth, 6));
  const [repeat, setRepeat] = useState<FundRepeat>(existing?.repeat ?? 'yearly');
  const [opening, setOpening] = useState<number | null>(existing ? existing.opening : null);
  const [category, setCategory] = useState(existing?.category ?? 'other');
  const [paidFrom, setPaidFrom] = useState<string | undefined>(existing?.paidFrom);
  const [isTax, setIsTax] = useState(!!existing?.tax);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <IconButton icon="chevronLeft" label={tr('Back')} onPress={() => router.back()} />
      <T v="title" style={{ flex: 1, fontSize: 28, lineHeight: 34 }} numberOfLines={2}>
        {existing ? tr('Edit sinking fund') : tr('New sinking fund')}
      </T>
    </View>
  );

  if (!hasFeature(prefs, 'sinkingFunds'))
    return (
      <Screen>
        {header}
        <Card>
          <T v="body">{tr('Sinking funds are part of Cuenta Pro.')}</T>
        </Card>
      </Screen>
    );

  // A new fund previews from this month; an existing one from what it has saved so far.
  const preview = (() => {
    if (!target) return null;
    if (existing) {
      const draft: SinkingFund = { ...existing, target, due, repeat, opening: opening ?? 0 };
      const d = syncSetAside(upsert(data, 'funds', draft), draft, currentMonth);
      const s = fundStatus(d, draft, currentMonth);
      return { monthly: s.needed, months: s.monthsLeft, due: s.due };
    }
    return { monthly: monthlyNeeded(target, opening ?? 0, currentMonth, due), months: monthsToSave(currentMonth, due), due };
  })();

  const pickTemplate = (t: (typeof FUND_TEMPLATES)[number]) => {
    setName(tr(t.name));
    setCategory(t.category);
    setRepeat(t.repeat);
    setIsTax(!!t.tax);
    if (t.month) setDue(nextMonthNumbered(currentMonth, t.month));
    if (t.tax && taxPot) {
      setDue(taxPot.due);
      if (taxPot.amount > 0) setTarget(taxPot.amount);
    }
  };

  const save = () => {
    const finalName = name.trim();
    if (!finalName) return setError(tr('Add a name'));
    if (!target || target <= 0) return setError(tr('Enter what it costs'));
    const now = new Date().toISOString();
    const fund: SinkingFund = {
      id: existing?.id ?? newId(),
      name: finalName,
      target,
      due,
      repeat,
      opening: Math.max(0, opening ?? 0),
      start: existing?.start ?? currentMonth,
      category,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    if (paidFrom && people.includes(paidFrom)) fund.paidFrom = paidFrom;
    if (isTax) fund.tax = true;
    if (existing?.closed && fund.repeat === 'once') fund.closed = true;
    replaceData((d) => syncSetAside(upsert(d, 'funds', fund), fund, currentMonth));
    toast(tr(existing ? 'Saved {name}' : 'Added {name}', { name: finalName }));
    router.back();
  };

  const del = () => {
    if (!existing) return;
    const before = data;
    replaceData((d) => {
      // Past months keep their history; this month and later stop setting money aside.
      const months = { ...d.months };
      for (const [k, m] of Object.entries(months))
        if (k >= currentMonth) months[k] = { ...m, expenses: m.expenses.filter((e) => e.fund !== existing.id) };
      return remove({ ...d, months }, 'funds', existing.id);
    });
    toast(tr('Deleted {name}', { name: existing.name }), () => replaceData(before));
    router.dismissTo('/budget');
  };

  return (
    <Screen>
      {header}
      {!existing && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {FUND_TEMPLATES.map((t) => (
            <Pill key={t.name} label={tr(t.name)} on={name === tr(t.name)} onPress={() => pickTemplate(t)} />
          ))}
        </View>
      )}
      {isTax && (
        <Card style={{ gap: 4, backgroundColor: c.selectedBg }}>
          <T v="bold">{tr('Tax pot')}</T>
          <T v="sub">
            {taxPot
              ? tr('This quarter the Tax tab expects {x} for Modelo 130 and 303, filed in {m}.', { x: formatEuro(taxPot.amount), m: monthLabel(taxPot.due) })
              : tr('Set up the Tax tab to fill this in from your Modelo 130 and 303 estimate. Until then, enter what you usually pay each quarter.')}
          </T>
        </Card>
      )}
      <Card style={{ gap: 12 }}>
        <Field label={tr('Name')}>
          <TextField value={name} onChangeText={setName} label={tr('Name')} placeholder={tr('e.g. Car insurance')} />
        </Field>
        <Field label={tr('It costs')}>
          <AmountField value={target} onChange={setTarget} label={tr('It costs')} />
        </Field>
        <Field label={tr('Next due')}>
          <MonthButton month={due} onPress={() => setPicking(true)} />
        </Field>
        <Field label={tr('How often')}>
          <Seg options={REPEATS} value={repeat} onChange={setRepeat} />
        </Field>
        <Field label={tr('Already saved (optional)')}>
          <AmountField value={opening} onChange={setOpening} label={tr('Already saved (optional)')} />
        </Field>
        {showPayer && (
          <Field label={tr('Paid by')}>
            <Choice
              options={[{ value: '', label: tr('Shared') }, ...people.map((p) => ({ value: p, label: p }))]}
              value={paidFrom ?? ''}
              onChange={(v) => setPaidFrom(v || undefined)}
            />
          </Field>
        )}
        {preview && (
          <View style={{ backgroundColor: c.selectedBg, borderRadius: 14, padding: 12, gap: 2 }} accessibilityLiveRegion="polite">
            <T v="bold">{tr('Set aside {x} a month', { x: formatEuro(preview.monthly) })}</T>
            <T v="sub">
              {tr(preview.months === 1 ? '1 month to {m} · counts as a bill from {start}' : '{n} months to {m} · counts as a bill from {start}', {
                n: preview.months,
                m: monthLabel(preview.due),
                start: monthLabel(currentMonth),
              })}
            </T>
          </View>
        )}
        {error && (
          <T v="bold" color={c.danger}>
            {error}
          </T>
        )}
      </Card>
      <PrimaryButton label={tr('Save sinking fund')} onPress={save} />
      {existing && <PrimaryButton ghost label={tr('Delete sinking fund')} onPress={del} />}

      <MonthSheet
        visible={picking}
        title="When is it due?"
        selected={due}
        currentMonth={currentMonth}
        maxMonth={shiftMonth(currentMonth, 60)}
        onPick={(m) => {
          setDue(m < currentMonth ? currentMonth : m);
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    </Screen>
  );
}
