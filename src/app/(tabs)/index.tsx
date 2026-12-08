import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { useAddSheet } from '../../features/AddSheet';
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
import { Icon, LogoMark } from '../../ui/Icon';
import { useWide } from '../../ui/layout';
import { Avatar, Card, Hero, IconButton, OutlineButton, PillLight, Ring, Screen, SectionHead, T, pressedStyle, softBox } from '../../ui/kit';
import { cardShadow, fonts, personColor, taxText, useTheme } from '../../ui/theme';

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

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
        {wide ? (
          // The sidebar already shows the logo on wide screens.
          <T v="title">Home</T>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <LogoMark size={32} bg={c.pine} sun={c.tax} />
            <T style={{ fontFamily: fonts.display, fontSize: 18, letterSpacing: -0.3 }}>
              Autónomo<T style={{ fontFamily: fonts.display, fontSize: 18 }} color={c.accent}>
                +
              </T>
            </T>
          </View>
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
            style={({ pressed }) => [{ width: 40, height: 40, borderRadius: 14, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' }, cardShadow(c), pressed && pressedStyle]}
            accessibilityRole="switch"
            accessibilityState={{ checked: privacy.hidden }}
            accessibilityLabel={tr('Hide amounts')}
            accessibilityHint={tr('Hold to peek while hidden')}
          >
            <Icon name={privacy.hidden ? 'eyeOff' : 'eye'} color={c.ink} size={19} />
          </Pressable>
          <IconButton icon="people" label={tr('Settings')} onPress={() => router.navigate('/settings')} />
        </View>
      </View>

      <Hero>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
          <PillLight onPress={() => router.navigate('/budget')}>{monthLabel(currentMonth)} ▾</PillLight>
          <PillLight>
            {tr('Day {d} of {n}', { d: today.getDate(), n: daysInMonth })}
          </PillLight>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ flex: 1 }}>
            <T v="label" color={c.onPineMuted}>
              {tr('Left to save')}
            </T>
            <T v="big" color={s.leftover < 0 ? '#FFB4A2' : '#fff'} adjustsFontSizeToFit numberOfLines={1}>
              {formatEuro(s.leftover)}
            </T>
            <T v="sub" color={c.onPineMuted}>
              {tr(partner ? 'of {x} combined income' : 'of {x} income', { x: formatEuro(s.income) })}
            </T>
          </View>
          <View style={{ width: 96, height: 96 }}>
            <Ring
              size={96}
              track="rgba(255,255,255,0.12)"
              parts={[
                [s.expenses, c.onPineMuted],
                [s.oneOff, c.tax],
                [Math.max(s.leftover, 0), c.save],
              ]}
            />
            <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
              <T style={{ fontFamily: fonts.display, fontSize: 20, color: '#fff' }}>{pct}%</T>
            </View>
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 14 }}>
          <Legend color={c.onPineMuted} label={tr('Bills {x}', { x: formatEuro(s.expenses) })} />
          <Legend color={c.tax} label={tr('Spending {x}', { x: formatEuro(s.oneOff) })} />
          <Legend color={c.save} label={tr('Saved')} />
        </View>
      </Hero>

      {people.length === 0 ? (
        <Card style={{ gap: 10 }}>
          <T v="bold">{tr('Start by adding your incomes')}</T>
          <T v="sub">Add each person&apos;s monthly income, then your regular bills.</T>
          <OutlineButton label={tr('+ Add income')} onPress={() => openSheet({ kind: 'incomes' })} />
        </Card>
      ) : !partner ? null : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {people.map((p, i) => {
            const col = personColor(c, i);
            const ratio = p.income > 0 ? Math.max(0, Math.min(1, p.left / p.income)) : 0;
            return (
              <Pressable
                key={p.name + i}
                onPress={() => router.navigate('/budget')}
                style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: col.soft, borderRadius: 20, padding: 14 }}
                accessibilityRole="button"
                accessibilityLabel={`${p.name} has ${formatEuro(p.left)} left`}
              >
                <Avatar name={p.name} color={col.solid} />
                <T v="sub" style={{ marginTop: 10 }}>
                  {tr('{name} has left', { name: p.name })}
                </T>
                <T style={{ fontFamily: fonts.display, fontSize: 20, letterSpacing: -0.4 }} color={p.left < 0 ? c.danger : c.ink}>
                  {formatEuro(p.left)}
                </T>
                <View style={{ height: 6, borderRadius: 9, backgroundColor: c.card, marginTop: 10, overflow: 'hidden' }}>
                  <View style={{ width: `${ratio * 100}%`, height: '100%', backgroundColor: col.solid, borderRadius: 9 }} />
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      {(estimate || iva303) && (
        <>
          <SectionHead title={tr('Tax this quarter')} action={tr('Details')} onAction={() => router.navigate('/tax')} />
          <NextDeadline compact />
          <Pressable
            onPress={() => router.navigate('/tax')}
            style={({ pressed }) => [{ ...softBox(c, c.taxSoft), gap: 8 }, pressed && pressedStyle]}
            accessibilityRole="button"
          >
            {estimate && <TaxLine code="130" title={tr('Income tax · Q{q}', { q: estimate.quarter })} amount={estimate.result.toPay} />}
            {iva303 && <TaxLine code="303" title={tr('IVA · Q{q}', { q: iva303.quarter })} amount={iva303.toPay} />}
            <View style={{ borderTopWidth: 1, borderTopColor: c.tax + '55', paddingTop: 8, flexDirection: 'row', justifyContent: 'space-between' }}>
              <T v="bold" style={{ fontSize: 14 }}>
                {tr('Keep aside for tax')}
              </T>
              <T v="amount" style={{ fontSize: 16 }} color={taxText(c)}>
                {formatEuro((estimate?.result.toPay ?? 0) + (iva303?.toPay ?? 0))}
              </T>
            </View>
          </Pressable>
        </>
      )}

      {(invoiceCount > 0 || taxReady) && (
        <Pressable
          onPress={() => router.push('/invoices')}
          style={({ pressed }) => [{ ...softBox(c, c.card), flexDirection: 'row', alignItems: 'center', gap: 12 }, cardShadow(c), pressed && pressedStyle]}
          accessibilityRole="button"
        >
          <View style={{ width: 38, height: 38, borderRadius: 14, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="invoice" color={c.accent} size={20} />
          </View>
          <View style={{ flex: 1 }}>
            <T v="bold" style={{ fontSize: 14 }}>
              {tr('Invoices')}
            </T>
            <T v="sub">
              {unpaid.length ? tr('{n} unpaid · {sum}', { n: unpaid.length, sum: formatEuro(unpaidSum) }) : invoiceCount ? tr('All paid') : tr('Log your invoices to fill in Modelo 130 and 303')}
            </T>
          </View>
          <Icon name="chevronRight" color={c.muted} size={16} />
        </Pressable>
      )}

      {goals.length > 0 && (
        <Pressable onPress={() => router.push('/goals')} style={({ pressed }) => [{ ...softBox(c, c.saveSoft), gap: 8 }, pressed && pressedStyle]} accessibilityRole="button">
          <T v="bold" style={{ fontSize: 14 }}>
            {tr('Savings goals')}
          </T>
          {goals.slice(0, 3).map((g) => {
            const p = goalProgress(g, currentMonth);
            return (
              <View key={g.id} style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <T v="sub" color={c.ink}>
                    {g.name}
                  </T>
                  <T v="sub">{p.pct}%</T>
                </View>
                <View style={{ height: 6, borderRadius: 6, backgroundColor: c.card, overflow: 'hidden' }}>
                  <View style={{ width: `${p.pct}%`, height: '100%', backgroundColor: c.save }} />
                </View>
              </View>
            );
          })}
        </Pressable>
      )}

      <SectionHead title={tr('Recent spending')} action={tr('See all')} onAction={() => router.navigate('/budget')} />
      <Card style={{ paddingVertical: 6, paddingHorizontal: 14 }}>
        {recent.length === 0 ? (
          <View style={{ paddingVertical: 12, gap: 8 }}>
            <T v="sub">{tr('Nothing spent yet this month. Tap + to add your first expense.')}</T>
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
          <T v="sub">Total {formatEuro(totalSaved)}</T>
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
                    backgroundColor: now ? c.save : t.saved === null ? c.line : c.saveSoft,
                  }}
                />
                <T v="sub" style={{ fontSize: 10 }}>
                  {monthLabel(t.month).slice(0, 3)}
                </T>
              </View>
            );
          })}
        </View>
      </Card>

      {business > 0 && (
        <View style={softBox(c, c.saveSoft)}>
          <T v="bold" color={c.save} style={{ fontSize: 14 }}>
            Business expenses this month: {formatEuro(business)}
          </T>
          <T v="sub">{tr('These feed the Tax tab automatically.')}</T>
        </View>
      )}
    </Screen>
  );
}

function TaxLine({ code, title, amount }: { code: string; title: string; amount: number }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ width: 38, height: 38, borderRadius: 14, backgroundColor: c.tax, alignItems: 'center', justifyContent: 'center' }}>
        <T style={{ fontFamily: fonts.display, fontSize: 12, color: '#fff' }}>{code}</T>
      </View>
      <T v="bold" style={{ flex: 1, fontSize: 14 }}>
        {title}
      </T>
      <View style={{ alignItems: 'flex-end' }}>
        <T v="amount" style={{ fontSize: 15 }}>
          {formatEuro(amount)}
        </T>
        <T v="sub" style={{ fontSize: 11 }}>
          {tr('estimate')}
        </T>
      </View>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: color }} />
      <T v="sub" color={c.onPineMuted} style={{ fontSize: 12 }}>
        {label}
      </T>
    </View>
  );
}
