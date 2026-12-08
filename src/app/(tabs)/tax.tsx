import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { monthLabel } from '../../lib/budget';
import { formatEuro } from '../../lib/money';
import { FiledQuarter, Quarter, SUPPORTED_YEAR, filingWindow } from '../../lib/tax/modelo130';
import { TaxSettings, TrackerResult, YesNoUnsure, blockers, defaultPeriod, startQuarterOf, trackQuarter } from '../../lib/tax/tracker';
import { useBudget } from '../../state/BudgetContext';
import { AmountField, Choice, Field, OptionList } from '../../ui/fields';
import { Icon } from '../../ui/Icon';
import { CuotaView } from '../../features/tax/CuotaView';
import { Modelo303View } from '../../features/tax/Modelo303View';
import { NextDeadline } from '../../features/tax/NextDeadline';
import { YearView } from '../../features/tax/YearView';
import { Step, StepKey, setupSteps } from '../../features/tax/setup';
import { deadlineFor } from '../../lib/tax/deadlines';
import { longDate, tr } from '../../i18n';
import { Card, Chip, Hero, OutlineButton, PageTitle, Screen, Seg, T, ToggleRow, pressedStyle, selectedBox, softBox } from '../../ui/kit';
import { TAP_MIN, fonts, radius, taxText, useTheme } from '../../ui/theme';

const yesNo = [
  { value: 'no' as const, label: 'No' },
  { value: 'yes' as const, label: 'Yes' },
  { value: 'unsure' as const, label: 'Not sure' },
];

type TaxView = '130' | '303' | 'cuota' | 'year';

/** One plain line under the tabs, so the Spanish tax names always come with an explanation. */
const VIEW_HINT: Record<TaxView, string> = {
  '130': 'Modelo 130: the advance on your income tax (IRPF) you pay every quarter.',
  '303': 'Modelo 303: the IVA you charged minus the IVA you paid, every quarter.',
  cuota: 'Cuota de autónomo: your monthly social security payment.',
  year: 'The whole year at a glance, and a pack for your gestor.',
};

export default function TaxTab() {
  const { ready } = useBudget();
  const [view, setView] = useState<TaxView>('130');
  if (!ready) return null;
  return (
    <Screen>
      <PageTitle es="Impuestos" title={tr('Tax')} right={<Chip label={`${SUPPORTED_YEAR}`} />} />
      <Seg<TaxView>
        options={[
          { key: '130', label: 'Income tax' },
          { key: '303', label: 'IVA' },
          { key: 'cuota', label: 'Cuota' },
          { key: 'year', label: 'Year' },
        ]}
        value={view}
        onChange={setView}
      />
      <T v="sub" style={{ marginHorizontal: 2 }}>
        {tr(VIEW_HINT[view])}
      </T>
      <NextDeadline />
      {view === '130' && <Modelo130View />}
      {view === '303' && <Modelo303View />}
      {view === 'cuota' && <CuotaView />}
      {view === 'year' && <YearView />}
    </Screen>
  );
}

function Modelo130View() {
  const { c } = useTheme();
  const { data, tax, setTax, ready, prefs } = useBudget();
  const today = new Date();
  const initial = defaultPeriod(today);
  const [quarter, setQuarter] = useState<Quarter>(initial.year === SUPPORTED_YEAR ? initial.quarter : 4);
  const [showBoxes, setShowBoxes] = useState(false);
  const year = SUPPORTED_YEAR;

  const incomeNames = useMemo(() => {
    const names = new Set<string>();
    Object.values(data.months).forEach((m) => m.incomes.forEach((i) => names.add(i.name)));
    return [...names];
  }, [data.months]);

  if (!ready) return null;

  const blocked = blockers(tax, year);
  const canCompute = blocked.length === 0 || blocked.every((b) => b.title.startsWith('You probably'));
  const track = canCompute ? trackQuarter(data, tax, year, quarter, today) : null;
  const running = track && track.months[track.months.length - 1] < `${year}-${String(quarter * 3).padStart(2, '0')}`;
  // Last day to file, moved past weekends and holidays (30 Jan 2027 is a Saturday → 1 Feb).
  const due = longDate(deadlineFor(year, quarter).closes);
  // Quarters whose filing window has passed can have a filed form, whichever quarter is being viewed.
  const filedUpTo: Quarter = year < initial.year ? 4 : year === initial.year ? initial.quarter : 1;
  const filedHere = quarter < 4 ? tax.filed[quarter as 1 | 2 | 3] : undefined;

  const steps = setupSteps(tax, filedUpTo);
  const left = steps.filter((st) => !st.done).length;

  return (
    <>
      <Hero strip>
        <T v="label" color={c.onPineMuted}>
          {tr(running ? 'Q{q} estimate so far · due {due}' : 'Q{q} estimate · due {due}', { q: quarter, due })}
        </T>
        {track ? (
          <>
            <T v="big" color="#fff" fit>
              {formatEuro(track.result.toPay)}
            </T>
            <T v="sub" color={c.onPineMuted}>
              {track.beforeStart
                ? tr('Nothing to file: your activity started in Q{n}.', { n: startQuarterOf(tax) })
                : basedOn(track, tax.autonomoIncome ?? '')}
            </T>
          </>
        ) : (
          <View style={{ gap: 4, marginTop: 4 }}>
            <T v="h3" color="#fff">
              {tr(left === 1 ? '1 step left' : '{n} steps left', { n: left })}
            </T>
            <T v="sub" color={c.onPineMuted}>
              {tr('Finish the tax setup below to see what to pay. It takes about two minutes.')}
            </T>
          </View>
        )}
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 16 }} accessibilityRole="tablist">
          {([1, 2, 3, 4] as Quarter[]).map((q) => {
            const on = q === quarter;
            const filed = q < 4 && !!tax.filed[q as 1 | 2 | 3];
            const isNow = q === initial.quarter && year === initial.year;
            const past = year < initial.year || (year === initial.year && q < initial.quarter);
            const status =
              q < startQuarterOf(tax) ? tr('Not started') : filed ? tr('Paid') : isNow ? tr('Now') : past ? tr('Not entered') : tr('Later');
            return (
              <Pressable
                key={q}
                onPress={() => setQuarter(q)}
                style={({ pressed }) => ({
                  flex: 1,
                  minHeight: 60,
                  borderRadius: 12,
                  paddingVertical: 8,
                  paddingHorizontal: 2,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 2,
                  borderColor: on ? '#FFFFFF' : 'transparent',
                  backgroundColor: on ? '#FFFFFF' : pressed ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.12)',
                })}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${tr('Quarter {q}', { q })}, ${status}`}
              >
                <T v="bold" maxScale={1.15} color={on ? c.ink : '#fff'} style={{ fontFamily: fonts.bodyBold }}>
                  Q{q}
                </T>
                <T maxScale={1.15} numberOfLines={2} color={on ? c.ink : c.onPineMuted} style={{ fontFamily: fonts.bodySemi, fontSize: 12, lineHeight: 15, textAlign: 'center' }}>
                  {status}
                </T>
              </Pressable>
            );
          })}
        </View>
      </Hero>

      {filedHere && (
        <Card style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
          <Tick />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="bold">{tr('You paid Q{q}: box 19 was {x}', { q: quarter, x: formatEuro(filedHere.box19) })}</T>
            <T v="sub">
              {tr(
                filedHere.box01 !== undefined
                  ? 'The working below is rebuilt from that form. Later quarters use what you filed.'
                  : 'Later quarters use what you filed. Import the form to see this quarter box by box.',
              )}
            </T>
          </View>
        </Card>
      )}

      {!filedHere && quarter < filedUpTo && (
        <Pressable
          onPress={() => router.push('/modelo130-import')}
          style={({ pressed }) => [softBox(c), { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72 }, pressed && pressedStyle]}
          accessibilityRole="button"
        >
          <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="tabTax" color={c.icon} size={22} />
          </View>
          <View style={{ flex: 1 }}>
            <T v="bold">{tr('Already paid Q{q}? Upload your Modelo 130', { q: quarter })}</T>
            <T v="sub">{tr('PDF or photo. Replaces the estimate with what you filed, no need to add those months.')}</T>
          </View>
          <Icon name="chevronRight" color={c.muted} size={18} />
        </Pressable>
      )}

      {blocked.length > 0 && blocked.some((b) => !b.title.startsWith('Choose')) && (
        <Card style={{ gap: 12, borderColor: c.tax, borderWidth: 2 }}>
          {blocked
            .filter((b) => !b.title.startsWith('Choose'))
            .map((b) => (
              <View key={b.title} style={{ flexDirection: 'row', gap: 12 }}>
                <Icon name="info" color={taxText(c)} size={22} />
                <View style={{ flex: 1 }}>
                  <T v="bold">{tr(b.title)}</T>
                  <T v="sub">{tr(b.detail)}</T>
                </View>
              </View>
            ))}
        </Card>
      )}

      {track && (
        <Card style={{ gap: 10 }}>
          <T v="h3">{tr('How it’s worked out')}</T>
          <Line label={tr('Autónomo income this year')} value={track.income} />
          <Line label={tr('Business expenses')} value={-track.expenses} />
          <Line label={tr('Hard-to-justify allowance')} value={-track.result.allowance} />
          <Line label={tr('{p}% of profit', { p: Math.round(track.result.rate * 100) })} value={track.result.box04} />
          <Line label={tr('Paid in earlier quarters')} value={-track.result.box05} />
          {track.result.box06 > 0 && <Line label={tr('Retenciones (tax your clients held back)')} value={-track.result.box06} />}
          {track.result.box13 > 0 && <Line label={tr('Low-income reduction')} value={-track.result.box13} />}
          {track.result.box15 > 0 && <Line label={tr('Earlier negative results')} value={-track.result.box15} />}
          <Line label={tr('To pay (box 19)')} value={track.result.toPay} strong />
          {track.result.toDeductLater > 0 && (
            <T v="sub" color={c.save}>
              {tr('Negative result: {x} can be deducted in a later quarter.', { x: formatEuro(track.result.toDeductLater) })}
            </T>
          )}
          {quarter === 4 && track.result.box19 < 0 && (
            <T v="sub" color={c.save}>
              {tr('A negative Q4 result is settled in the annual tax return (Renta).')}
            </T>
          )}
          <T v="sub">
            {tr('File between {w}.', { w: filingWindow(year, quarter) })}
            {running ? ' ' + tr('Updates as you add income and expenses.') : ''}
          </T>
          <Pressable
            onPress={() => setShowBoxes(!showBoxes)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showBoxes }}
            style={({ pressed }) => [{ minHeight: TAP_MIN, flexDirection: 'row', alignItems: 'center', gap: 8 }, pressed && { opacity: 0.6 }]}
          >
            <T v="bold" color={c.accent}>
              {tr(showBoxes ? 'Hide the form, box by box' : 'Show the form, box by box')}
            </T>
            <Icon name={showBoxes ? 'chevronDown' : 'chevronRight'} color={c.accent} size={18} />
          </Pressable>
          {showBoxes && <Boxes r={track.result} />}
        </Card>
      )}

      {track && running && track.result.toPay > 0 && (
        <Card style={{ gap: 4 }}>
          <T v="bold">{tr('Set aside about {x} a month', { x: formatEuro(Math.ceil(track.result.toPay / 3 / 100) * 100) })}</T>
          <T v="sub">{tr('So the Q{q} payment isn’t a surprise.', { q: quarter })}</T>
        </Card>
      )}

      {track && (track.missingMonths.length > 0 || track.prevYearUnsure || track.previousSources.includes('estimated')) && (
        <Card style={{ gap: 8 }}>
          {track.missingMonths.length > 0 && (
            <T v="body">
              {tr('No data for {months}. Add those months on the Budget tab, or they count as zero.', {
                months: track.missingMonths.map((m) => monthLabel(m).split(' ')[0]).join(', '),
              })}
              {quarter > 1 && ' ' + tr('If you already filed earlier quarters, import those forms instead.')}
            </T>
          )}
          {track.missingMonths.length > 0 && quarter > 1 && (
            <OutlineButton label={tr('Import a filed Modelo 130')} onPress={() => router.push('/modelo130-import')} />
          )}
          {track.previousSources.includes('estimated') && (
            <T v="body">{tr('Earlier quarters are estimated from your data. Enter what you actually filed below for an exact result.')}</T>
          )}
          {track.prevYearUnsure && <T v="body">{tr('Last year’s profit isn’t set, so no low-income reduction is applied.')}</T>}
        </Card>
      )}

      <SetupChecklist steps={steps} left={left} tax={tax} setTax={setTax} incomeNames={incomeNames} upTo={filedUpTo} />

      <T v="sub" style={{ textAlign: 'center' }}>
        {tr(
          'Estimate only, not tax advice. Based on the Tax Agency’s Modelo 130 instructions and Real Decreto-ley 43/2026 (10% / 3.000 € allowance in Q4 2026). Amounts should exclude IVA (under recargo de equivalencia, include it). Check with your gestor before filing.',
        )}
      </T>
    </>
  );
}

function Tick({ size = 28 }: { size?: number }) {
  const { c } = useTheme();
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.save, alignItems: 'center', justifyContent: 'center' }}
      accessibilityLabel={tr('Done')}
    >
      <Icon name="check" color="#fff" size={size * 0.6} strokeWidth={3} />
    </View>
  );
}

/** "N steps left" and a numbered checklist: done steps get a green tick, the current step is open. */
function SetupChecklist({
  steps,
  left,
  tax,
  setTax,
  incomeNames,
  upTo,
}: {
  steps: Step[];
  left: number;
  tax: TaxSettings;
  setTax: (u: Partial<TaxSettings>) => void;
  incomeNames: string[];
  upTo: Quarter;
}) {
  const { c } = useTheme();
  const current = steps.find((st) => !st.done)?.key;
  // The current step is open; tapping a step opens or closes it.
  const [open, setOpen] = useState<StepKey | 'more' | null | undefined>(undefined);
  const openKey = open === undefined ? current : open;
  const [moreOpen, setMoreOpen] = useState(false);
  return (
    <>
      <View style={{ marginTop: 8, marginHorizontal: 2, gap: 2 }}>
        <T v="h3">{tr('Tax setup')}</T>
        <T v="bold" color={left ? c.accent : c.save}>
          {left === 0 ? tr('All done. Change anything here at any time.') : tr(left === 1 ? '1 step left' : '{n} steps left', { n: left })}
        </T>
      </View>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        {steps.map((st, i) => {
          const isOpen = openKey === st.key;
          const isCurrent = st.key === current;
          return (
            <View key={st.key} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: c.divider }}>
              <Pressable
                onPress={() => setOpen(isOpen ? null : st.key)}
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 10 }, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityState={{ expanded: isOpen }}
                accessibilityLabel={`${tr('Step {n}', { n: i + 1 })}: ${st.title}${st.done ? `, ${tr('Done')}` : ''}`}
              >
                {st.done ? (
                  <Tick />
                ) : (
                  <View
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 14,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: isCurrent ? c.selected : 'transparent',
                      borderWidth: 2,
                      borderColor: isCurrent ? c.selected : c.muted,
                    }}
                  >
                    <T maxScale={1.15} style={{ fontFamily: fonts.bodyBold, fontSize: 14, lineHeight: 18 }} color={isCurrent ? '#fff' : c.muted}>
                      {i + 1}
                    </T>
                  </View>
                )}
                <T v="bold" style={{ flex: 1, fontFamily: isCurrent ? fonts.bodyBold : fonts.bodySemi }} color={st.done ? c.muted : c.ink}>
                  {st.title}
                </T>
                <Icon name={isOpen ? 'chevronDown' : 'chevronRight'} color={c.muted} size={18} />
              </Pressable>
              {isOpen && (
                <View style={{ gap: 18, paddingBottom: 18, paddingLeft: 40 }}>
                  {st.key === 'income' && <IncomeStep tax={tax} setTax={setTax} incomeNames={incomeNames} />}
                  {st.key === 'iva' && <IvaStep tax={tax} setTax={setTax} />}
                  {st.key === 'profit' && <ProfitStep tax={tax} setTax={setTax} />}
                  {st.key === 'filed' && <FiledQuarters tax={tax} setTax={setTax} upTo={upTo} />}
                </View>
              )}
            </View>
          );
        })}
      </Card>

      <Pressable
        onPress={() => setMoreOpen(!moreOpen)}
        style={({ pressed }) => [softBox(c), { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64 }, pressed && pressedStyle]}
        accessibilityRole="button"
        accessibilityState={{ expanded: moreOpen }}
      >
        <View style={{ flex: 1 }}>
          <T v="bold">{tr('More options')}</T>
          <T v="sub">{tr('Retenciones, special rates and cases the app can’t calculate. Most people can skip this.')}</T>
        </View>
        <Icon name={moreOpen ? 'chevronDown' : 'chevronRight'} color={c.muted} size={18} />
      </Pressable>
      {moreOpen && <MoreOptions tax={tax} setTax={setTax} />}
    </>
  );
}

type StepProps = { tax: TaxSettings; setTax: (u: Partial<TaxSettings>) => void };

function IncomeStep({ tax, setTax, incomeNames }: StepProps & { incomeNames: string[] }) {
  return (
    <>
      <Field label={tr('Where your income comes from')}>
        <OptionList
          label={tr('Where your income comes from')}
          options={[
            { value: 'budget', label: tr('Budget income'), hint: tr('The income you enter each month on the Budget tab.') },
            {
              value: 'invoices',
              label: tr('My invoices'),
              hint: tr('Most accurate: income counts on the invoice date and retenciones fill in by themselves.'),
            },
          ]}
          value={tax.incomeFrom ?? (tax.autonomoIncome ? 'budget' : undefined)}
          onChange={(v) => setTax({ incomeFrom: v as 'budget' | 'invoices' })}
        />
      </Field>
      {tax.incomeFrom !== 'invoices' && (
        <Field label={tr('Which income is your autónomo income?')} help={tr('Only this income counts toward Modelo 130.')}>
          {incomeNames.length === 0 ? (
            <T v="sub">{tr('Add your income on the Budget tab first.')}</T>
          ) : (
            <Choice options={incomeNames.map((n) => ({ value: n, label: n }))} value={tax.autonomoIncome} onChange={(v) => setTax({ autonomoIncome: v })} />
          )}
        </Field>
      )}
    </>
  );
}

function IvaStep({ tax, setTax }: StepProps) {
  return (
    <Field label={tr('Do you charge IVA?')}>
      <OptionList
        label={tr('Do you charge IVA?')}
        options={[
          { value: 'general', label: tr('I charge IVA'), hint: tr('Most common. You file Modelo 303 every quarter.') },
          { value: 'exempt', label: tr('Exempt activity'), hint: tr('For example health care or regulated teaching (art. 20). No Modelo 303.') },
          { value: 'recargo', label: tr('Recargo de equivalencia'), hint: tr('Shops selling to the public. Your suppliers charge the IVA for you. Enter sales and costs including IVA.') },
          { value: 'igicIpsi', label: tr('Canarias, Ceuta or Melilla'), hint: tr('You charge IGIC or IPSI instead of IVA. The app works out income tax but not Modelo 420 or IPSI returns.') },
        ]}
        value={tax.ivaRegime}
        onChange={(v) => setTax({ ivaRegime: v as TaxSettings['ivaRegime'] })}
      />
    </Field>
  );
}

function ProfitStep({ tax, setTax }: StepProps) {
  return (
    <>
      <Field label={tr('Method')}>
        <OptionList
          label={tr('Method')}
          options={[
            { value: 'simplificada', label: 'Simplificada', hint: tr('Most common. Best if unsure.') },
            { value: 'normal', label: 'Normal', hint: tr('For businesses with over 600.000 € a year in sales.') },
            { value: 'modulos', label: 'Módulos', hint: tr('Fixed amounts by type of business. Uses Modelo 131, which the app doesn’t do.') },
          ]}
          value={tax.method}
          onChange={(v) => setTax({ method: v })}
        />
      </Field>
      <Field
        label={tr('Last year’s net activity profit')}
        help={tr('Your 2025 profit from the activity (rendimiento neto). 12.000 € or less lowers each payment by 25–100 €.')}
      >
        <OptionList
          label={tr('Last year’s net activity profit')}
          options={[
            { value: 'amount', label: tr('Enter amount') },
            { value: 'none', label: tr('No activity last year') },
            { value: 'unsure', label: tr('Not sure'), hint: tr('No reduction is applied until you enter it.') },
          ]}
          value={tax.prevYear.kind}
          onChange={(v) =>
            setTax({
              prevYear: v === 'amount' ? { kind: 'amount', amount: tax.prevYear.kind === 'amount' ? tax.prevYear.amount : 0 } : { kind: v },
            })
          }
        />
        {tax.prevYear.kind === 'amount' && (
          <AmountField label={tr('Last year’s net profit')} value={tax.prevYear.amount} onChange={(v) => setTax({ prevYear: { kind: 'amount', amount: v ?? 0 } })} />
        )}
      </Field>
    </>
  );
}

function MoreOptions({ tax, setTax }: StepProps) {
  return (
    <Card style={{ gap: 18 }}>
      {tax.incomeFrom !== 'invoices' && (
        <Field label={tr('Retenciones so far this year')} help={tr('Retenciones: tax your clients held back from your invoices. Usually 0 € for foreign clients.')}>
          <AmountField label={tr('Retenciones')} value={tax.retenciones} onChange={(v) => setTax({ retenciones: v ?? 0 })} />
        </Field>
      )}
      <ToggleRow
        title={tr('I chose the art. 26 reduction')}
        sub={tr('Instead of the hard-to-justify allowance')}
        value={tax.art26Reduction}
        onChange={(v) => setTax({ art26Reduction: v })}
      />
      <Field label={tr('Reduced 8% rate')} help={tr('Only for activity in Ceuta or Melilla, or La Palma in Q3–Q4 2026.')}>
        <Choice
          options={[
            { value: 'none', label: 'No' },
            { value: 'ceutaMelilla', label: 'Ceuta / Melilla' },
            { value: 'laPalma', label: 'La Palma' },
          ]}
          value={tax.reducedRate}
          onChange={(v) => setTax({ reducedRate: v })}
        />
      </Field>
      <T v="h3">{tr('Can the app calculate your case?')}</T>
      <Question
        label={tr('Is your activity agricultural, livestock, forestry or fishing?')}
        value={tax.agricultural}
        onChange={(v) => setTax({ agricultural: v })}
      />
      <Question
        label={tr('Is your tax home in País Vasco or Navarra?')}
        help={tr('Those regions have their own income tax rules and forms, which the app doesn’t do.')}
        value={tax.foral ?? 'no'}
        onChange={(v) => setTax({ foral: v })}
      />
      <Question
        label={tr('Did you register as autónomo after March this year?')}
        value={tax.startedAfterQ1}
        onChange={(v) => setTax({ startedAfterQ1: v })}
      />
      {tax.startedAfterQ1 === 'yes' && (
        <Field label={tr('Quarter you started in')}>
          <Choice
            options={[
              { value: '2', label: tr('Q2 (Apr–Jun)') },
              { value: '3', label: tr('Q3 (Jul–Sep)') },
              { value: '4', label: tr('Q4 (Oct–Dec)') },
            ]}
            value={tax.startQuarter ? (String(tax.startQuarter) as '2' | '3' | '4') : undefined}
            onChange={(v) => setTax({ startQuarter: Number(v) as 2 | 3 | 4 })}
          />
        </Field>
      )}
      <Question
        label={tr('Was at least 70% of last year’s professional income subject to retención?')}
        help={tr('If yes, you may not need to file Modelo 130 at all. In your first year, the 70% test uses this quarter’s income instead.')}
        value={tax.seventyPercentRule}
        onChange={(v) => setTax({ seventyPercentRule: v })}
      />
    </Card>
  );
}

function Line({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  const { c } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 12,
        paddingTop: strong ? 12 : 0,
        borderTopWidth: strong ? 1 : 0,
        borderTopColor: c.divider,
      }}
    >
      <T v={strong ? 'bold' : 'sub'} style={{ flexShrink: 1 }} color={strong ? c.ink : c.muted}>
        {label}
      </T>
      <T v="amount" style={strong ? { fontFamily: fonts.display, fontSize: 20 } : undefined} color={strong ? taxText(c) : c.ink}>
        {formatEuro(value)}
      </T>
    </View>
  );
}

function Boxes({ r }: { r: ReturnType<typeof trackQuarter>['result'] }) {
  const rows: [string, string, number][] = [
    ['01', 'Ingresos computables', r.box01],
    ['02', 'Gastos fiscalmente deducibles', r.box02],
    ['03', 'Rendimiento neto', r.box03],
    ['04', `${Math.round(r.rate * 100)}% del importe de la casilla 03`, r.box04],
    ['05', 'Pagos fraccionados de trimestres anteriores', r.box05],
    ['06', 'Retenciones e ingresos a cuenta', r.box06],
    ['07', 'Pago fraccionado previo', r.box07],
    ['12', 'Total liquidación', r.box12],
    ['13', 'Minoración (art. 110.3 c)', r.box13],
    ['14', 'Diferencia', r.box14],
    ['15', 'Resultados negativos de trimestres anteriores', r.box15],
    ['16', 'Deducción vivienda habitual', r.box16],
    ['17', 'Total', r.box17],
    ['18', 'Complementaria: resultado anterior', r.box18],
    ['19', 'Resultado de la autoliquidación', r.box19],
  ];
  return (
    <View style={{ gap: 6, marginTop: 4 }}>
      <T v="sub">{tr('{rule}. Box 02 includes it.', { rule: r.allowanceRule })}</T>
      {rows.map(([n, label, v]) => (
        <View key={n} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <T v="sub" style={{ width: 24, fontVariant: ['tabular-nums'] }}>
            {n}
          </T>
          <T style={{ flex: 1 }}>{label}</T>
          <T v="amount">
            {formatEuro(v)}
          </T>
        </View>
      ))}
    </View>
  );
}

function Question({
  label,
  help,
  value,
  onChange,
}: {
  label: string;
  help?: string;
  value: YesNoUnsure;
  onChange: (v: YesNoUnsure) => void;
}) {
  return (
    <Field label={label} help={help}>
      <Choice options={yesNo} value={value} onChange={onChange} />
    </Field>
  );
}

/** "Based on Ian's income and business expenses, January–November", or where an imported form covers the start of the year. */
function basedOn(track: TrackerResult, who: string): string {
  const month = (key: string) => monthLabel(key).split(' ')[0];
  const last = track.months[track.months.length - 1];
  const first = track.months[0];
  if (!track.seededFrom)
    return first && !first.endsWith('-01')
      ? tr('Based on {who}’s income and business expenses, {from}–{m}', { who, from: month(first), m: month(last) })
      : tr('Based on {who}’s income and business expenses, January–{m}', { who, m: month(last) });
  const { quarter, throughMonth } = track.seededFrom;
  if (throughMonth >= last) return tr('Based on {who}’s filed Q{q} Modelo 130, January–{m}', { who, q: quarter, m: month(throughMonth) });
  const next = track.months[track.months.indexOf(throughMonth) + 1];
  return tr('January–{m} from the filed Q{q} form, {rest} from your budget', {
    m: month(throughMonth),
    q: quarter,
    rest: next === last ? month(next) : `${month(next)}–${month(last)}`,
  });
}

function FiledQuarters({
  tax,
  setTax,
  upTo,
}: {
  tax: TaxSettings;
  setTax: (u: Partial<TaxSettings>) => void;
  upTo: Quarter;
}) {
  const { c } = useTheme();
  const quarters = ([1, 2, 3] as const).filter((q) => q < upTo && q >= startQuarterOf(tax));
  const update = (q: 1 | 2 | 3, patch: Partial<FiledQuarter> | null) => {
    const filed = { ...tax.filed };
    if (patch === null) delete filed[q];
    else filed[q] = { box07: 0, box15: 0, box16: 0, box19: 0, ...filed[q], ...patch };
    setTax({ filed });
  };
  return (
    <View style={{ gap: 12 }}>
      <Pressable
        onPress={() => router.push('/modelo130-import')}
        style={({ pressed }) => [selectedBox(c, false), { flexDirection: 'row', alignItems: 'center', gap: 12 }, pressed && pressedStyle]}
        accessibilityRole="button"
      >
        <Icon name="camera" color={c.icon} size={22} />
        <View style={{ flex: 1 }}>
          <T v="bold">{tr('Import a filed form')}</T>
          <T v="sub">{tr('PDF or photo. Fills in every box, including income and expenses so far this year.')}</T>
        </View>
      </Pressable>
      <T v="sub">{tr('Or copy boxes 07, 15 and 19 from the Modelo 130 forms you filed. Leave a quarter empty to estimate it from your data.')}</T>
      {quarters.map((q) => {
        const f = tax.filed[q];
        return (
          <View key={q} style={{ gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.divider }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View>
                <T v="h3">
                  Q{q} · {f ? tr('Paid') : tr('Not entered')}
                </T>
                {f?.box01 !== undefined && (
                  <T v="sub">
                    {tr('Imported · income {x} to date', { x: formatEuro(f.box01) })}
                  </T>
                )}
              </View>
              {f && (
                <Pressable
                  onPress={() => update(q, null)}
                  accessibilityRole="button"
                  style={({ pressed }) => [{ minHeight: TAP_MIN, justifyContent: 'center', paddingHorizontal: 8 }, pressed && { opacity: 0.6 }]}
                >
                  <T v="bold" color={c.accent}>
                    {tr('Clear')}
                  </T>
                </Pressable>
              )}
            </View>
            {(['box07', 'box15', 'box19'] as const).map((box) => (
              <View key={box} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <T v="label" style={{ width: 64 }}>
                  {tr('Box {n}', { n: box.slice(3) })}
                </T>
                <View style={{ flex: 1 }}>
                  <SignedAmount
                    label={`Q${q} box ${box.slice(3)}`}
                    value={f ? f[box] : null}
                    onChange={(v) => update(q, { [box]: v ?? 0 })}
                  />
                </View>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

/** Amount field that also accepts a leading minus (boxes 07 and 19 can be negative). */
function SignedAmount({ value, onChange, label }: { value: number | null; onChange: (v: number | null) => void; label: string }) {
  const { c } = useTheme();
  const negative = value !== null && value < 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Pressable
        onPress={() => value !== null && onChange(-value)}
        style={{
          width: TAP_MIN,
          height: 52,
          borderRadius: radius.md,
          borderWidth: negative ? 2 : 1,
          borderColor: negative ? c.danger : c.line,
          backgroundColor: negative ? c.danger : c.card,
          alignItems: 'center',
          justifyContent: 'center',
        }}
        accessibilityRole="button"
        accessibilityLabel={`${label}: switch sign`}
      >
        <T v="bold" color={negative ? '#fff' : c.ink} style={{ fontSize: 18 }}>
          {negative ? '−' : '+'}
        </T>
      </Pressable>
      <View style={{ flex: 1 }}>
        <AmountField
          label={label}
          value={value === null ? null : Math.abs(value)}
          onChange={(v) => onChange(v === null ? null : negative ? -v : v)}
        />
      </View>
    </View>
  );
}
