import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useAddSheet } from '../AddSheet';
import { BudgetsCard } from '../BudgetBar';
import { FundsCard } from '../Funds';
import { ItemRow, shortDate } from '../ItemRow';
import { deadlineFor } from '../../lib/tax/deadlines';
import { longDate, tr } from '../../i18n';
import { budgetData, budgetRecord, emptyMonth, monthLabel, partnerOn, savingsTrend, sumDeductible, summarize } from '../../lib/budget';
import { formatEuro } from '../../lib/money';
import { computeModelo303 } from '../../lib/tax/modelo303';
import { blockers, defaultPeriod, trackQuarter } from '../../lib/tax/tracker';
import { useBudget } from '../../state/BudgetContext';
import { usePrivacy } from '../../state/privacy';
import { Icon } from '../../ui/Icon';
import { OVERVIEW_MAX } from '../../ui/layout';
import { Card, CategoryIcon, Hero, OutlineButton, PageTitle, PillLight, PrimaryButton, Ring, Screen, T, isHovered, pressedStyle } from '../../ui/kit';
import { TAP_MIN, cardShadow, fonts, radius, taxText, useTheme } from '../../ui/theme';
import { filedUpToFor, setupSteps } from '../tax/setup';

/** One-tap starting points for Quick add: the sheet opens with the name and category filled in. */
const QUICK = [
  { name: 'Groceries', category: 'food' },
  { name: 'Fuel', category: 'transport' },
  { name: 'Eating out', category: 'fun' },
  { name: 'Work costs', category: 'work' },
] as const;

const HERO_BILLS = '#9DB4F0';
const CHART_PAST = '#A9BCEB';

/**
 * The web app's Overview: a desktop dashboard instead of the phone column. Cards sit in rows that wrap,
 * so on a narrow window they stack. Only reads data; every change goes through the usual Add sheet.
 */
export function Overview() {
  const { c } = useTheme();
  const { data, currentMonth, prefs, tax } = useBudget();
  const openSheet = useAddSheet();
  const privacy = usePrivacy();
  const record = budgetRecord(prefs, data.months[currentMonth] ?? emptyMonth(currentMonth));
  const s = summarize(record);
  const partner = partnerOn(prefs, record);
  const names = record.incomes.map((i) => i.name);
  const monthName = monthLabel(currentMonth).split(' ')[0];
  const pct = s.income > 0 ? Math.round((Math.max(s.leftover, 0) / s.income) * 100) : 0;
  const business = sumDeductible(record.expenses) + sumDeductible(record.oneOffs);

  const today = new Date();
  const period = defaultPeriod(today);
  const taxReady = (!!tax.autonomoIncome || tax.incomeFrom === 'invoices') && blockers(tax, period.year).length === 0;
  const estimate = taxReady ? trackQuarter(data, tax, period.year, period.quarter, today) : null;
  const iva303 =
    (taxReady || (data.invoices ?? []).length > 0) && (tax.ivaRegime ?? 'general') === 'general'
      ? computeModelo303(data, period.year, period.quarter, tax.ivaCarryIn ?? 0)
      : null;
  // Last day to file, moved past weekends and holidays (30 Jan 2027 is a Saturday → 1 Feb).
  const due = longDate(deadlineFor(period.year, period.quarter).closes);
  const steps = setupSteps(tax, filedUpToFor(period, period.year));
  const done = steps.filter((st) => st.done).length;

  const trend = savingsTrend(budgetData(prefs, data), currentMonth, 6);
  const max = Math.max(1, ...trend.map((t) => Math.max(t.saved ?? 0, 0)));
  const recent = [...record.oneOffs].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(0, 5);

  return (
    <Screen max={OVERVIEW_MAX}>
      <PageTitle
        es="Resumen"
        title={tr('Overview')}
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T v="sub">{tr('Day {d} of {n}', { d: today.getDate(), n: new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate() })}</T>
            <Pressable
              onPress={privacy.toggle}
              style={(st) => [
                { minHeight: TAP_MIN, paddingHorizontal: 14, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', gap: 8 },
                { backgroundColor: isHovered(st) ? c.divider : c.card },
                cardShadow(c),
              ]}
              accessibilityRole="switch"
              accessibilityState={{ checked: privacy.hidden }}
              accessibilityLabel={tr('Hide amounts')}
            >
              <Icon name={privacy.hidden ? 'eyeOff' : 'eye'} color={c.ink} size={20} />
              <T v="bold">{tr(privacy.hidden ? 'Show amounts' : 'Hide amounts')}</T>
            </Pressable>
          </View>
        }
      />

      <Row>
        <Hero strip style={{ flexGrow: 2, flexBasis: 520 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <PillLight onPress={() => router.navigate('/budget')}>{monthLabel(currentMonth)} ▾</PillLight>
          </View>
          {s.income === 0 ? (
            <View style={{ gap: 12, maxWidth: 520 }}>
              <T v="h3" color="#fff">
                {tr('Add your {month} income to see how much you can save', { month: monthName })}
              </T>
              <T v="sub" color={c.onPineMuted}>
                {tr('Enter what you earn after tax. Cuenta takes off your bills and spending and shows what is left.')}
              </T>
              <View style={{ alignSelf: 'flex-start' }}>
                <PrimaryButton accent label={tr('Add income')} onPress={() => openSheet({ kind: 'incomes' })} />
              </View>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 28, flexWrap: 'wrap' }}>
              <View style={{ flexGrow: 1, flexBasis: 260 }}>
                <T v="label" color={c.onPineMuted}>
                  {tr('Left to save')}
                </T>
                <T v="big" color={s.leftover < 0 ? '#FFB4A2' : '#fff'} style={{ fontSize: 56, lineHeight: 62 }} fit>
                  {formatEuro(s.leftover)}
                </T>
                <T v="sub" color={c.onPineMuted}>
                  {s.leftover < 0 ? tr('Over budget this month') : tr(partner ? 'of {x} combined income' : 'of {x} income', { x: formatEuro(s.income) })}
                </T>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                <View style={{ width: 96, height: 96 }}>
                  <Ring
                    size={96}
                    track="rgba(255,255,255,0.16)"
                    parts={[
                      [s.expenses, HERO_BILLS],
                      [s.oneOff, '#FFFFFF'],
                      [Math.max(s.leftover, 0), c.cta],
                    ]}
                  />
                  <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
                    <T style={{ fontFamily: fonts.display, fontSize: 22, color: '#fff' }}>{pct}%</T>
                  </View>
                </View>
                <View style={{ gap: 6 }}>
                  <Legend color={HERO_BILLS} label={tr('Bills {x}', { x: formatEuro(s.expenses) })} />
                  <Legend color="#FFFFFF" label={tr('Spending {x}', { x: formatEuro(s.oneOff) })} />
                  <Legend color={c.cta} label={tr('Saved {p}%', { p: pct })} />
                </View>
              </View>
            </View>
          )}
        </Hero>

        <Card style={{ flexGrow: 1, flexBasis: 300, gap: 12 }}>
          <T v="kicker">{tr('Q{q} tax payment', { q: period.quarter })}</T>
          {estimate || iva303 ? (
            <>
              <T style={{ fontFamily: fonts.display, fontSize: 36, lineHeight: 42, fontVariant: ['tabular-nums'] }} color={c.ink} fit>
                {formatEuro((estimate?.result.toPay ?? 0) + (iva303?.toPay ?? 0))}
              </T>
              <T v="sub">
                {[estimate && tr('Income tax {x}', { x: formatEuro(estimate.result.toPay) }), iva303 && tr('IVA {x}', { x: formatEuro(iva303.toPay) })]
                  .filter(Boolean)
                  .join(' · ')}
              </T>
            </>
          ) : (
            <T v="h3">{tr('Finish the tax setup to see what to pay')}</T>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="calendar" color={taxText(c)} size={20} />
            <T v="bold">{tr('Due {date}', { date: due })}</T>
          </View>
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T v="label">{tr('Tax setup')}</T>
              <T v="label" color={done === steps.length ? c.save : c.ink}>
                {tr('{d} of {n} steps done', { d: done, n: steps.length })}
              </T>
            </View>
            <View
              style={{ height: 8, borderRadius: 8, backgroundColor: c.divider, overflow: 'hidden' }}
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: steps.length, now: done }}
            >
              <View style={{ width: `${(done / steps.length) * 100}%`, height: '100%', backgroundColor: done === steps.length ? c.save : c.selected }} />
            </View>
          </View>
          <View style={{ flex: 1 }} />
          <OutlineButton label={tr(done === steps.length ? 'See how it’s worked out' : 'Finish tax setup')} onPress={() => router.navigate('/tax')} />
        </Card>
      </Row>

      {record.expenses.some((e) => e.tracked) && (
        <View style={{ gap: 8 }}>
          <T v="h3">{tr('Budgets')}</T>
          <BudgetsCard record={record} />
        </View>
      )}

      <FundsCard month={currentMonth} />

      <Row>
        <Card style={{ flexGrow: 1, flexBasis: 300, gap: 4 }}>
          <T v="h3" style={{ marginBottom: 8 }}>
            {tr('This month')}
          </T>
          <Total label={tr('Income')} value={formatEuro(s.income)} />
          <Total label={tr('Bills')} value={formatEuro(-s.expenses)} />
          <Total label={tr('Spending')} value={formatEuro(-s.oneOff)} />
          <Total label={tr('Left to save')} value={formatEuro(s.leftover)} strong color={s.leftover < 0 ? c.danger : c.save} />
          {business > 0 && (
            <T v="sub" style={{ marginTop: 8 }}>
              {tr('Business expenses this month: {x}', { x: formatEuro(business) })}
            </T>
          )}
        </Card>

        <Card style={{ flexGrow: 1, flexBasis: 300, gap: 12 }}>
          <T v="h3">{tr('Quick add spending')}</T>
          <T v="sub">{tr('Pick one to start, then type the amount.')}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {QUICK.map((q) => (
              <Pressable
                key={q.name}
                onPress={() => openSheet({ kind: 'oneOffs', template: { name: tr(q.name), category: q.category } })}
                style={(st) => [
                  {
                    flexGrow: 1,
                    flexBasis: 130,
                    minHeight: 56,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    paddingHorizontal: 12,
                    borderRadius: radius.md,
                    borderWidth: 1,
                    borderColor: isHovered(st) ? c.selected : c.line,
                    backgroundColor: isHovered(st) ? c.selectedBg : c.card,
                  },
                  st.pressed && pressedStyle,
                ]}
                accessibilityRole="button"
                accessibilityLabel={tr('Add {name}', { name: tr(q.name) })}
              >
                <CategoryIcon id={q.category} size={34} />
                <T v="bold">{tr(q.name)}</T>
              </Pressable>
            ))}
          </View>
          <PrimaryButton accent label={tr('Add spending')} onPress={() => openSheet({ kind: 'oneOffs' })} />
        </Card>

        <Card style={{ flexGrow: 1, flexBasis: 300, gap: 4 }}>
          <T v="h3" style={{ marginBottom: 4 }}>
            {tr('Tax setup')}
          </T>
          <T v="bold" color={done === steps.length ? c.save : c.accent} style={{ marginBottom: 4 }}>
            {done === steps.length
              ? tr('All done. Change anything here at any time.')
              : tr(steps.length - done === 1 ? '1 step left' : '{n} steps left', { n: steps.length - done })}
          </T>
          {steps.map((st, i) => (
            <View key={st.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
              {st.done ? (
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: c.save, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="check" color="#fff" size={15} strokeWidth={3} />
                </View>
              ) : (
                <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: c.muted, alignItems: 'center', justifyContent: 'center' }}>
                  <T style={{ fontFamily: fonts.bodyBold, fontSize: 13, lineHeight: 16 }} color={c.muted}>
                    {i + 1}
                  </T>
                </View>
              )}
              <T v={st.done ? 'sub' : 'bold'} style={{ flex: 1 }}>
                {st.title}
              </T>
            </View>
          ))}
          <View style={{ flex: 1, minHeight: 8 }} />
          <OutlineButton label={tr('Open tax setup')} onPress={() => router.navigate('/tax')} />
        </Card>
      </Row>

      <Row>
        <Card style={{ flexGrow: 1, flexBasis: 420, paddingVertical: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T v="h3">{tr('Recent spending')}</T>
            <Pressable
              onPress={() => router.navigate('/budget')}
              style={(st) => [{ minHeight: TAP_MIN, justifyContent: 'center', paddingHorizontal: 8, borderRadius: 10 }, isHovered(st) && { backgroundColor: c.divider }]}
              accessibilityRole="link"
            >
              <T v="bold" color={c.accent}>
                {tr('See all')}
              </T>
            </Pressable>
          </View>
          {recent.length === 0 ? (
            <View style={{ paddingVertical: 12 }}>
              <T v="sub">{tr('Nothing spent yet this month. Add what you buy to see where your money goes.')}</T>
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

        <Card style={{ flexGrow: 1, flexBasis: 420 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <T v="h3">{tr('Saved per month')}</T>
            <T v="sub">{tr('Total {x}', { x: formatEuro(trend.reduce((a, t) => a + (t.saved ?? 0), 0)) })}</T>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, height: 180 }}>
            {trend.map((t, i) => {
              const now = i === trend.length - 1;
              const h = t.saved && t.saved > 0 ? Math.max(6, (t.saved / max) * 140) : 6;
              return (
                <View
                  key={t.month}
                  style={{ flex: 1, alignItems: 'center', gap: 6, justifyContent: 'flex-end', height: '100%' }}
                  accessible
                  accessibilityLabel={`${monthLabel(t.month)}: ${t.saved === null ? tr('no data') : formatEuro(t.saved)}`}
                >
                  <T v="label" style={{ fontVariant: ['tabular-nums'] }} numberOfLines={1}>
                    {t.saved === null ? '' : formatEuro(Math.round(t.saved / 100) * 100).replace(',00', '')}
                  </T>
                  <View
                    style={{
                      width: '100%',
                      maxWidth: 56,
                      height: h,
                      borderTopLeftRadius: 8,
                      borderTopRightRadius: 8,
                      backgroundColor: now ? c.pine : t.saved === null ? c.line : CHART_PAST,
                    }}
                  />
                  <T v="label">{monthLabel(t.month).slice(0, 3)}</T>
                </View>
              );
            })}
          </View>
        </Card>
      </Row>
    </Screen>
  );
}

/** Cards side by side that wrap onto the next line on narrow windows. */
function Row({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 20, alignItems: 'stretch' }}>{children}</View>;
}

function Total({ label, value, strong, color }: { label: string; value: string; strong?: boolean; color?: string }) {
  const { c } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        minHeight: 44,
        borderTopWidth: strong ? 1 : 0,
        borderTopColor: c.divider,
        marginTop: strong ? 6 : 0,
      }}
    >
      <T v={strong ? 'bold' : 'sub'}>{label}</T>
      <T v="amount" style={strong ? { fontFamily: fonts.display, fontSize: 22 } : undefined} color={color ?? c.ink}>
        {value}
      </T>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: color }} />
      <T v="sub" color="#FFFFFF">
        {label}
      </T>
    </View>
  );
}
