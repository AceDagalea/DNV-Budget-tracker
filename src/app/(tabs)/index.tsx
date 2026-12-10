import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { useAddSheet } from '../../features/AddSheet';
import { BudgetsCard } from '../../features/BudgetBar';
import { FundsCard } from '../../features/Funds';
import { ItemRow, shortDate } from '../../features/ItemRow';
import { budgetData, budgetRecord, emptyMonth, monthLabel, partnerOn, perPerson, savingsTrend, sumDeductible, summarize } from '../../lib/budget';
import { formatEuro } from '../../lib/money';
import { NextDeadline } from '../../features/tax/NextDeadline';
import { tr } from '../../i18n';
import { goalProgress } from '../../lib/goals';
import { invoiceTotals } from '../../lib/invoices/calc';
import { computeModelo303 } from '../../lib/tax/modelo303';
import { blockers, defaultPeriod, trackQuarter } from '../../lib/tax/tracker';
import { useBudget } from '../../state/BudgetContext';
import { usePrivacy } from '../../state/privacy';
import { Icon } from '../../ui/Icon';
import { useWide } from '../../ui/layout';
import { Avatar, Card, Hero, IconButton, OutlineButton, PageTitle, PillLight, PrimaryButton, Ring, Screen, SectionHead, T, pressedStyle } from '../../ui/kit';
import { Lockup } from '../../ui/Logo';
import { Overview } from '../../features/web/Overview';
import { TAP_MIN, cardShadow, fonts, personColor, radius, taxText, useTheme } from '../../ui/theme';

/** Bills on the blue hero ring: a light blue that still shows against the track. */
const HERO_BILLS = '#9DB4F0';
/** Past months in the savings chart. */
const CHART_PAST = '#A9BCEB';

export default function Home() {
  const { c } = useTheme();
  const { data, currentMonth, prefs, tax } = useBudget();
  const openSheet = useAddSheet();
  const wide = useWide();
  const privacy = usePrivacy();
  const record = budgetRecord(prefs, data.months[currentMonth] ?? emptyMonth(currentMonth));
  const s = summarize(record);
  const { people } = perPerson(record, prefs.split);
  const names = record.incomes.map((i) => i.name);
  const partner = partnerOn(prefs, record);
  const today = new Date();
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const monthName = monthLabel(currentMonth).split(' ')[0];
  const pct = s.income > 0 ? Math.round((Math.max(s.leftover, 0) / s.income) * 100) : 0;

  const trend = savingsTrend(budgetData(prefs, data), currentMonth, 6);
  const max = Math.max(1, ...trend.map((t) => Math.max(t.saved ?? 0, 0)));
  const totalSaved = trend.reduce((a, t) => a + (t.saved ?? 0), 0);

  const recent = [...record.oneOffs].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(0, 3);
  const business = sumDeductible(record.expenses) + sumDeductible(record.oneOffs);

  const period = defaultPeriod(today);
  const taxReady = (!!tax.autonomoIncome || tax.incomeFrom === 'invoices') && blockers(tax, period.year).length === 0;
  const estimate = taxReady ? trackQuarter(data, tax, period.year, period.quarter, today) : null;
  const iva303 = (taxReady || (data.invoices ?? []).length > 0) && (tax.ivaRegime ?? 'general') === 'general' ? computeModelo303(data, period.year, period.quarter, tax.ivaCarryIn ?? 0) : null;
  const invoiceCount = (data.invoices ?? []).length;
  const unpaid = (data.invoices ?? []).filter((i) => i.status === 'issued' && !i.paidDate);
  const unpaidSum = unpaid.reduce((t, i) => t + invoiceTotals(i).toPay, 0);
  const goals = data.goals ?? [];

  // On a computer the web app shows a dashboard instead of the phone column.
  if (wide) return <Overview />;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
        {wide ? (
          // The sidebar already shows the logo on wide screens.
          <PageTitle es="Inicio" title={tr('Home')} />
        ) : (
          <Lockup size={26} />
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flexDirection: 'row' }}>
            {(partner ? names : []).slice(0, 3).map((n, i) => (
              <View key={n + i} style={{ marginLeft: i ? -8 : 0 }}>
                <Avatar name={n} color={personColor(c, i).solid} />
              </View>
            ))}
          </View>
          <Pressable
            onPress={privacy.toggle}
            onLongPress={() => privacy.hidden && privacy.peek(true)}
            onPressOut={() => privacy.peek(false)}
            delayLongPress={250}
            style={({ pressed }) => [{ width: TAP_MIN, height: TAP_MIN, borderRadius: radius.md, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' }, cardShadow(c), pressed && pressedStyle]}
            accessibilityRole="switch"
            accessibilityState={{ checked: privacy.hidden }}
            accessibilityLabel={tr('Hide amounts')}
            accessibilityHint={tr('Hold to peek while hidden')}
          >
            <Icon name={privacy.hidden ? 'eyeOff' : 'eye'} color={c.ink} size={21} />
          </Pressable>
          <IconButton icon="people" label={tr('Settings')} onPress={() => router.navigate('/settings')} />
        </View>
      </View>

      <Hero strip>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <PillLight onPress={() => router.navigate('/budget')}>{monthLabel(currentMonth)} ▾</PillLight>
          <T v="sub" color={c.onPineMuted}>
            {tr('Day {d} of {n}', { d: today.getDate(), n: daysInMonth })}
          </T>
        </View>
        {s.income === 0 ? (
          // Empty state: say what to do next instead of showing 0,00 €.
          <View style={{ gap: 12 }}>
            <T v="h3" color="#fff">
              {tr('Add your {month} income to see how much you can save', { month: monthName })}
            </T>
            <T v="sub" color={c.onPineMuted}>
              {tr('Enter what you earn after tax. Cuenta takes off your bills and spending and shows what is left.')}
            </T>
            <PrimaryButton accent label={tr('Add income')} onPress={() => openSheet({ kind: 'incomes' })} />
          </View>
        ) : (
          <>
            <T v="label" color={c.onPineMuted}>
              {tr('Left to save')}
            </T>
            <T v="big" color={s.leftover < 0 ? '#FFB4A2' : '#fff'} fit>
              {formatEuro(s.leftover)}
            </T>
            <T v="sub" color={c.onPineMuted}>
              {s.leftover < 0
                ? tr('Over budget this month')
                : tr(partner ? 'of {x} combined income' : 'of {x} income', { x: formatEuro(s.income) })}
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 16 }}>
              <View style={{ width: 76, height: 76 }}>
                <Ring
                  size={76}
                  track="rgba(255,255,255,0.16)"
                  parts={[
                    [s.expenses, HERO_BILLS],
                    [s.oneOff, '#FFFFFF'],
                    [Math.max(s.leftover, 0), c.cta],
                  ]}
                />
                <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
                  <T maxScale={1.15} style={{ fontFamily: fonts.display, fontSize: 18, color: '#fff' }} accessibilityLabel={tr('{p}% saved', { p: pct })}>
                    {pct}%
                  </T>
                </View>
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Legend color={HERO_BILLS} label={tr('Bills {x}', { x: formatEuro(s.expenses) })} />
                <Legend color="#FFFFFF" label={tr('Spending {x}', { x: formatEuro(s.oneOff) })} />
                <Legend color={c.cta} label={tr('Saved {p}%', { p: pct })} />
              </View>
            </View>
          </>
        )}
      </Hero>

      {people.length === 0 || !partner ? null : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {people.map((p, i) => {
            const col = personColor(c, i);
            const ratio = p.income > 0 ? Math.max(0, Math.min(1, p.left / p.income)) : 0;
            return (
              <Pressable
                key={p.name + i}
                onPress={() => router.navigate('/budget')}
                style={({ pressed }) => [{ flexBasis: '47%', flexGrow: 1, backgroundColor: c.card, borderRadius: radius.lg, padding: 16 }, cardShadow(c), pressed && pressedStyle]}
                accessibilityRole="button"
                accessibilityLabel={`${p.name} has ${formatEuro(p.left)} left`}
              >
                <Avatar name={p.name} color={col.solid} />
                <T v="sub" style={{ marginTop: 10 }}>
                  {tr('{name} has left', { name: p.name })}
                </T>
                <T fit style={{ fontFamily: fonts.display, fontSize: 22, lineHeight: 28, fontVariant: ['tabular-nums'] }} color={p.left < 0 ? c.danger : c.ink}>
                  {formatEuro(p.left)}
                </T>
                <View style={{ height: 8, borderRadius: 9, backgroundColor: c.divider, marginTop: 12, overflow: 'hidden' }}>
                  <View style={{ width: `${ratio * 100}%`, height: '100%', backgroundColor: col.solid, borderRadius: 9 }} />
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      {record.expenses.some((e) => e.tracked) && (
        <>
          <SectionHead title={tr('Budgets')} action={tr('See all')} onAction={() => router.navigate('/budget')} />
          <BudgetsCard record={record} />
        </>
      )}

      <FundsCard month={currentMonth} />

      {(estimate || iva303) && (
        <>
          <SectionHead title={tr('Tax this quarter')} action={tr('Details')} onAction={() => router.navigate('/tax')} />
          <NextDeadline compact />
          <Pressable
            onPress={() => router.navigate('/tax')}
            style={({ pressed }) => [{ backgroundColor: c.card, borderRadius: radius.lg, padding: 20, gap: 12 }, cardShadow(c), pressed && pressedStyle]}
            accessibilityRole="button"
            accessibilityHint={tr('Opens the Tax tab')}
          >
            {estimate && <TaxLine code="130" title={tr('Income tax · Q{q}', { q: estimate.quarter })} amount={estimate.result.toPay} />}
            {iva303 && <TaxLine code="303" title={tr('IVA · Q{q}', { q: iva303.quarter })} amount={iva303.toPay} />}
            <View style={{ borderTopWidth: 1, borderTopColor: c.divider, paddingTop: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T v="bold">
                {tr('Keep aside for tax')}
              </T>
              <T v="amount" style={{ fontFamily: fonts.display, fontSize: 20 }} color={taxText(c)}>
                {formatEuro((estimate?.result.toPay ?? 0) + (iva303?.toPay ?? 0))}
              </T>
            </View>
          </Pressable>
        </>
      )}

      {(invoiceCount > 0 || taxReady) && (
        <Pressable
          onPress={() => router.push('/invoices')}
          style={({ pressed }) => [{ backgroundColor: c.card, borderRadius: radius.lg, padding: 16, minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 14 }, cardShadow(c), pressed && pressedStyle]}
          accessibilityRole="button"
        >
          <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="invoice" color={c.icon} size={22} />
          </View>
          <View style={{ flex: 1 }}>
            <T v="bold">
              {tr('Invoices')}
            </T>
            <T v="sub">
              {unpaid.length ? tr('{n} unpaid · {sum}', { n: unpaid.length, sum: formatEuro(unpaidSum) }) : invoiceCount ? tr('All paid') : tr('Log your invoices to fill in Modelo 130 and 303')}
            </T>
          </View>
          <Icon name="chevronRight" color={c.muted} size={18} />
        </Pressable>
      )}

      {goals.length > 0 && (
        <Pressable
          onPress={() => router.push('/goals')}
          style={({ pressed }) => [{ backgroundColor: c.card, borderRadius: radius.lg, padding: 20, gap: 12 }, cardShadow(c), pressed && pressedStyle]}
          accessibilityRole="button"
        >
          <T v="h3">{tr('Savings goals')}</T>
          {goals.slice(0, 3).map((g) => {
            const p = goalProgress(g, currentMonth);
            return (
              <View key={g.id} style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <T v="body">{g.name}</T>
                  <T v="amount">{p.pct}%</T>
                </View>
                <View style={{ height: 8, borderRadius: 6, backgroundColor: c.divider, overflow: 'hidden' }}>
                  <View style={{ width: `${p.pct}%`, height: '100%', backgroundColor: c.save }} />
                </View>
              </View>
            );
          })}
        </Pressable>
      )}

      <SectionHead title={tr('Recent spending')} action={tr('See all')} onAction={() => router.navigate('/budget')} />
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        {recent.length === 0 ? (
          <View style={{ paddingVertical: 16, gap: 12 }}>
            <T v="sub">{tr('Nothing spent yet this month. Add what you buy to see where your money goes.')}</T>
            <OutlineButton label={tr('Add spending')} onPress={() => openSheet({ kind: 'oneOffs' })} />
          </View>
        ) : (
          recent.map((e, i) => (
            <ItemRow
              key={e.id}
              item={e}
              people={names}
              showPayer={partner}
              first={i === 0}
              sub={e.date ? shortDate(e.date, today) : undefined}
              onPress={() => openSheet({ kind: 'oneOffs', item: e })}
            />
          ))
        )}
      </Card>

      <SectionHead title={tr('Saved per month')} />
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 4 }}>
          <T v="sub">{tr('Total {x}', { x: formatEuro(totalSaved) })}</T>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 92 }}>
          {trend.map((t, i) => {
            const now = i === trend.length - 1;
            const h = t.saved && t.saved > 0 ? Math.max(4, (t.saved / max) * 70) : 4;
            return (
              <View key={t.month} style={{ flex: 1, alignItems: 'center', gap: 4, justifyContent: 'flex-end', height: '100%' }}>
                <View
                  style={{
                    width: '100%',
                    height: h,
                    borderTopLeftRadius: 6,
                    borderTopRightRadius: 6,
                    borderBottomLeftRadius: 3,
                    borderBottomRightRadius: 3,
                    backgroundColor: now ? c.pine : t.saved === null ? c.line : CHART_PAST,
                  }}
                />
                <T v="sub" style={{ fontSize: 14 }}>
                  {monthLabel(t.month).slice(0, 3)}
                </T>
              </View>
            );
          })}
        </View>
      </Card>

      {business > 0 && (
        <Card style={{ gap: 4 }}>
          <T v="bold">{tr('Business expenses this month: {x}', { x: formatEuro(business) })}</T>
          <T v="sub">{tr('These feed the Tax tab automatically.')}</T>
        </Card>
      )}
    </Screen>
  );
}

function TaxLine({ code, title, amount }: { code: string; title: string; amount: number }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: c.tax, alignItems: 'center', justifyContent: 'center' }}>
        <T maxScale={1.15} style={{ fontFamily: fonts.display, fontSize: 14, color: c.onCta }}>
          {code}
        </T>
      </View>
      <T v="bold" style={{ flex: 1 }}>
        {title}
      </T>
      <View style={{ alignItems: 'flex-end' }}>
        <T v="amount">{formatEuro(amount)}</T>
        <T v="label">
          {tr('estimate')}
        </T>
      </View>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: color }} />
      <T v="sub" color="#FFFFFF" style={{ flexShrink: 1 }}>
        {label}
      </T>
    </View>
  );
}
