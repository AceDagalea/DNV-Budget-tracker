import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { monthLabel } from '../../lib/budget';
import { formatEuro } from '../../lib/money';
import { FiledQuarter, Quarter, SUPPORTED_YEAR, filingWindow } from '../../lib/tax/modelo130';
import { TaxSettings, TrackerResult, YesNoUnsure, blockers, defaultPeriod, trackQuarter } from '../../lib/tax/tracker';
import { useBudget } from '../../state/BudgetContext';
import { AmountField, Choice, Field } from '../../ui/fields';
import { Icon } from '../../ui/Icon';
import { CuotaView } from '../../features/tax/CuotaView';
import { Modelo303View } from '../../features/tax/Modelo303View';
import { NextDeadline } from '../../features/tax/NextDeadline';
import { YearView } from '../../features/tax/YearView';
import { tr } from '../../i18n';
import { Card, Chip, Hero, SectionHead, Screen, Seg, T, ToggleRow, softBox } from '../../ui/kit';
import { fonts, taxText, useTheme } from '../../ui/theme';

const yesNo = [
  { value: 'no' as const, label: 'No' },
  { value: 'yes' as const, label: 'Yes' },
  { value: 'unsure' as const, label: 'Not sure' },
];

type TaxView = '130' | '303' | 'cuota' | 'year';

export default function TaxTab() {
  const { ready } = useBudget();
  const [view, setView] = useState<TaxView>('130');
  if (!ready) return null;
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T v="title">{tr('Tax')}</T>
        <Chip label={`${SUPPORTED_YEAR}`} />
      </View>
      <Seg<TaxView>
        options={[
          { key: '130', label: 'IRPF 130' },
          { key: '303', label: 'IVA 303' },
          { key: 'cuota', label: tr('Cuota') },
          { key: 'year', label: tr('Year') },
        ]}
        value={view}
        onChange={setView}
      />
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
  const due = filingWindow(year, quarter).split('–')[1];
  // Quarters whose filing window has passed can have a filed form, whichever quarter is being viewed.
  const filedUpTo: Quarter = year < initial.year ? 4 : year === initial.year ? initial.quarter : 1;
  const filedHere = quarter < 4 ? tax.filed[quarter as 1 | 2 | 3] : undefined;

  return (
    <>

      <Hero>
        <T v="label" color={c.onPineMuted}>
          Q{quarter} estimate{running ? ' so far' : ''} · due {due}
        </T>
        <T v="big" color="#fff" adjustsFontSizeToFit numberOfLines={1}>
          {track ? formatEuro(track.result.toPay) : '—'}
        </T>
        <T v="sub" color={c.onPineMuted}>
          {track ? basedOn(track, tax.autonomoIncome ?? '') : 'Finish the setup below to see your estimate'}
        </T>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 14 }}>
          {([1, 2, 3, 4] as Quarter[]).map((q) => {
            const on = q === quarter;
            const filed = q < 4 && !!tax.filed[q as 1 | 2 | 3];
            return (
              <Pressable
                key={q}
                onPress={() => setQuarter(q)}
                style={{
                  flex: 1,
                  borderRadius: 12,
                  paddingVertical: 7,
                  alignItems: 'center',
                  backgroundColor: on ? c.accent : 'rgba(255,255,255,0.1)',
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`Quarter ${q}`}
              >
                <T v="bold" color="#fff" style={{ fontSize: 13 }}>
                  Q{q}
                </T>
                <T color={on ? '#fff' : c.onPineMuted} style={{ fontFamily: fonts.bodySemi, fontSize: 10.5 }}>
                  {filed ? 'Filed' : q === initial.quarter && year === initial.year ? 'Now' : q < initial.quarter ? 'Past' : 'Later'}
                </T>
              </Pressable>
            );
          })}
        </View>
      </Hero>

      {filedHere && (
        <View style={softBox(c, c.saveSoft)}>
          <T v="bold">You filed Q{quarter}: box 19 was {formatEuro(filedHere.box19)}</T>
          <T v="sub">
            {filedHere.box01 !== undefined
              ? 'The working below is rebuilt from that form. Later quarters use what you filed.'
              : 'Later quarters use what you filed. Import the form to see this quarter box by box.'}
          </T>
        </View>
      )}

      {!filedHere && quarter < filedUpTo && (
        <Pressable
          onPress={() => router.push('/modelo130-import')}
          style={[softBox(c, c.accentSoft), { flexDirection: 'row', alignItems: 'center', gap: 10 }]}
          accessibilityRole="button"
        >
          <Icon name="tabTax" color={c.accent} size={22} />
          <View style={{ flex: 1 }}>
            <T v="bold">Already filed Q{quarter}? Upload your Modelo 130</T>
            <T v="sub" style={{ fontSize: 12 }}>
              PDF or photo. Replaces the estimate with what you filed, no need to add those months.
            </T>
          </View>
          <Icon name="chevronRight" color={c.muted} size={16} />
        </Pressable>
      )}

      {blocked.length > 0 && (
        <View style={[softBox(c, c.taxSoft), { gap: 10 }]}>
          {blocked.map((b) => (
            <View key={b.title}>
              <T v="bold" color={taxText(c)}>
                {b.title}
              </T>
              <T v="sub">{b.detail}</T>
            </View>
          ))}
        </View>
      )}

      {track && (
        <Card style={{ gap: 6 }}>
          <T v="label" style={{ marginBottom: 4 }}>
            How it&apos;s worked out
          </T>
          <Line label={tr('Autónomo income this year')} value={track.income} />
          <Line label={tr('Business expenses')} value={-track.expenses} />
          <Line label={tr('Hard-to-justify allowance')} value={-track.result.allowance} />
          <Line label={`${Math.round(track.result.rate * 100)}% of profit`} value={track.result.box04} />
          <Line label={tr('Paid in earlier quarters')} value={-track.result.box05} />
          {track.result.box06 > 0 && <Line label={tr('Retenciones')} value={-track.result.box06} />}
          {track.result.box13 > 0 && <Line label={tr('Low-income reduction')} value={-track.result.box13} />}
          {track.result.box15 > 0 && <Line label={tr('Earlier negative results')} value={-track.result.box15} />}
          <Line label={tr('To pay (box 19)')} value={track.result.toPay} strong />
          {track.result.toDeductLater > 0 && (
            <T v="sub" color={c.save}>
              Negative result: {formatEuro(track.result.toDeductLater)} can be deducted in a later quarter.
            </T>
          )}
          {quarter === 4 && track.result.box19 < 0 && (
            <T v="sub" color={c.save}>
              A negative Q4 result is settled in the annual tax return (Renta).
            </T>
          )}
          <T v="sub">
            {tr('File between {w}.', { w: filingWindow(year, quarter) })}{running ? ' ' + tr('Updates as you add income and expenses.') : ''}
          </T>
          <Pressable onPress={() => setShowBoxes(!showBoxes)} accessibilityRole="button" style={{ paddingTop: 6 }}>
            <T v="bold" color={c.accent} style={{ fontSize: 14 }}>
              {showBoxes ? 'Hide' : 'Show'} the form, box by box
            </T>
          </Pressable>
          {showBoxes && <Boxes r={track.result} />}
        </Card>
      )}

      {track && running && track.result.toPay > 0 && (
        <View style={softBox(c, c.accentSoft)}>
          <T v="bold">Set aside about {formatEuro(Math.ceil(track.result.toPay / 3 / 100) * 100)} a month</T>
          <T v="sub">So the Q{quarter} payment isn&apos;t a surprise.</T>
        </View>
      )}

      {track && (track.missingMonths.length > 0 || track.prevYearUnsure || track.previousSources.includes('estimated')) && (
        <View style={[softBox(c, c.card), { gap: 6 }]}>
          {track.missingMonths.length > 0 && (
            <T v="sub" color={c.ink}>
              {tr('No data for {months}. Add those months on the Budget tab, or they count as zero.', { months: track.missingMonths.map((m) => monthLabel(m).split(' ')[0]).join(', ') })}
              {quarter > 1 && ' ' + tr('If you already filed earlier quarters, import those forms instead.')}
            </T>
          )}
          {track.missingMonths.length > 0 && quarter > 1 && (
            <Pressable onPress={() => router.push('/modelo130-import')} accessibilityRole="button" style={{ paddingTop: 2 }}>
              <T v="bold" color={c.accent} style={{ fontSize: 14 }}>
                {tr('Import a filed Modelo 130')}
              </T>
            </Pressable>
          )}
          {track.previousSources.includes('estimated') && (
            <T v="sub" color={c.ink}>
              {tr('Earlier quarters are estimated from your data. Enter what you actually filed below for an exact result.')}
            </T>
          )}
          {track.prevYearUnsure && (
            <T v="sub" color={c.ink}>
              Last year&apos;s profit isn&apos;t set, so no low-income reduction is applied.
            </T>
          )}
        </View>
      )}

      <SectionHead title={tr('Tax setup')} />
      <Settings tax={tax} setTax={setTax} incomeNames={incomeNames} />
      {filedUpTo > 1 && (
        <>
          <SectionHead title={tr('Already filed this year')} />
          <FiledQuarters tax={tax} setTax={setTax} upTo={filedUpTo} />
        </>
      )}

      <T v="sub" style={{ textAlign: 'center', fontSize: 12 }}>
        Estimate only, not tax advice. Based on the Tax Agency&apos;s Modelo 130 instructions and Real Decreto-ley 43/2026 (10% / €3,000
        allowance in Q4 2026). Amounts should exclude IVA. Check with your gestor before filing.
      </T>
    </>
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
        gap: 8,
        paddingTop: strong ? 8 : 0,
        borderTopWidth: strong ? 1 : 0,
        borderTopColor: c.line,
      }}
    >
      <T v={strong ? 'bold' : 'sub'} style={{ flexShrink: 1, fontSize: 14 }} color={strong ? c.ink : c.muted}>
        {label}
      </T>
      <T v="amount" style={{ fontSize: 14 }} color={strong ? taxText(c) : c.ink}>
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
      <T v="sub">{r.allowanceRule}. Box 02 includes it.</T>
      {rows.map(([n, label, v]) => (
        <View key={n} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <T v="sub" style={{ width: 24, fontVariant: ['tabular-nums'] }}>
            {n}
          </T>
          <T style={{ flex: 1, fontSize: 13 }}>{label}</T>
          <T v="amount" style={{ fontSize: 13 }}>
            {formatEuro(v)}
          </T>
        </View>
      ))}
    </View>
  );
}

function Settings({ tax, setTax, incomeNames }: { tax: TaxSettings; setTax: (u: Partial<TaxSettings>) => void; incomeNames: string[] }) {
  const prevKind = tax.prevYear.kind;
  return (
    <Card style={{ gap: 18 }}>
      <Field label={tr('Where your income comes from')} help={tr('Invoices are the most accurate: income counts on the invoice date and retenciones fill in by themselves.')}>
        <Choice
          options={[
            { value: 'budget', label: tr('Budget income') },
            { value: 'invoices', label: tr('My invoices') },
          ]}
          value={tax.incomeFrom ?? 'budget'}
          onChange={(v) => setTax({ incomeFrom: v as 'budget' | 'invoices' })}
        />
      </Field>
      <Field label={tr('IVA')} help={tr('Most autónomos charge IVA and file Modelo 303. Exempt activities (art. 20, e.g. health or regulated teaching) don’t.')}>
        <Choice
          options={[
            { value: 'general', label: tr('I charge IVA') },
            { value: 'exempt', label: tr('Exempt activity') },
            { value: 'recargo', label: tr('Recargo de equivalencia') },
          ]}
          value={tax.ivaRegime ?? 'general'}
          onChange={(v) => setTax({ ivaRegime: v as TaxSettings['ivaRegime'] })}
        />
      </Field>
      {tax.incomeFrom !== 'invoices' && (
      <Field label={tr('Which income is your autónomo income?')} help="Only this income counts toward Modelo 130.">
        {incomeNames.length === 0 ? (
          <T v="sub">{tr('Add your income on the Budget tab first.')}</T>
        ) : (
          <Choice
            options={incomeNames.map((n) => ({ value: n, label: n }))}
            value={tax.autonomoIncome}
            onChange={(v) => setTax({ autonomoIncome: v })}
          />
        )}
      </Field>
      )}

      <Field label={tr('Method')} help="Most autónomos use estimación directa simplificada.">
        <Choice
          options={[
            { value: 'simplificada', label: 'Simplificada' },
            { value: 'normal', label: 'Normal' },
            { value: 'modulos', label: 'Módulos' },
          ]}
          value={tax.method}
          onChange={(v) => setTax({ method: v })}
        />
      </Field>

      <Field
        label={tr('Last year’s net activity profit')}
        help="Your 2025 rendimiento neto from the activity. €12,000 or less lowers each payment by €25–€100."
      >
        <Choice
          options={[
            { value: 'amount', label: 'Enter amount' },
            { value: 'none', label: 'No activity last year' },
            { value: 'unsure', label: 'Not sure' },
          ]}
          value={prevKind}
          onChange={(v) =>
            setTax({
              prevYear: v === 'amount' ? { kind: 'amount', amount: tax.prevYear.kind === 'amount' ? tax.prevYear.amount : 0 } : { kind: v },
            })
          }
        />
        {tax.prevYear.kind === 'amount' && (
          <AmountField
            label={tr('Last year’s net profit')}
            value={tax.prevYear.amount}
            onChange={(v) => setTax({ prevYear: { kind: 'amount', amount: v ?? 0 } })}
          />
        )}
      </Field>

      {tax.incomeFrom !== 'invoices' && (
      <Field label={tr('Retenciones so far this year')} help="Tax your clients withheld on your invoices. Usually €0 for foreign clients.">
        <AmountField label={tr('Retenciones')} value={tax.retenciones} onChange={(v) => setTax({ retenciones: v ?? 0 })} />
      </Field>
      )}

      <ToggleRow
        title={tr('I chose the art. 26 reduction')}
        sub={tr('Instead of the hard-to-justify allowance')}
        value={tax.art26Reduction}
        onChange={(v) => setTax({ art26Reduction: v })}
      />

      <Field label={tr('Reduced 8% rate')} help="Only for activity in Ceuta or Melilla, or La Palma in Q3–Q4 2026.">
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
        label={tr('Did you register as autónomo after March this year?')}
        value={tax.startedAfterQ1}
        onChange={(v) => setTax({ startedAfterQ1: v })}
      />
      <Question
        label={tr('Was at least 70% of last year’s professional income subject to retención?')}
        help="If yes, you may not need to file Modelo 130 at all."
        value={tax.seventyPercentRule}
        onChange={(v) => setTax({ seventyPercentRule: v })}
      />
    </Card>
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
  if (!track.seededFrom) return `Based on ${who}'s income and business expenses, January–${month(last)}`;
  const { quarter, throughMonth } = track.seededFrom;
  if (throughMonth >= last) return `Based on ${who}'s filed Q${quarter} Modelo 130, January–${month(throughMonth)}`;
  const next = track.months[track.months.indexOf(throughMonth) + 1];
  return `January–${month(throughMonth)} from the filed Q${quarter} form, ${month(next)}${next === last ? '' : `–${month(last)}`} from your budget`;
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
  const quarters = ([1, 2, 3] as const).filter((q) => q < upTo);
  const update = (q: 1 | 2 | 3, patch: Partial<FiledQuarter> | null) => {
    const filed = { ...tax.filed };
    if (patch === null) delete filed[q];
    else filed[q] = { box07: 0, box15: 0, box16: 0, box19: 0, ...filed[q], ...patch };
    setTax({ filed });
  };
  return (
    <Card style={{ gap: 12 }}>
      <Pressable
        onPress={() => router.push('/modelo130-import')}
        style={[softBox(c, c.accentSoft), { flexDirection: 'row', alignItems: 'center', gap: 10 }]}
        accessibilityRole="button"
      >
        <Icon name="camera" color={c.accent} size={20} />
        <View style={{ flex: 1 }}>
          <T v="bold" style={{ fontSize: 14 }}>
            {tr('Import a filed form')}
          </T>
          <T v="sub" style={{ fontSize: 12 }}>
            PDF or photo. Fills in every box, including income and expenses so far this year.
          </T>
        </View>
      </Pressable>
      <T v="sub">{tr('Or copy boxes 07, 15 and 19 from the Modelo 130 forms you filed. Leave a quarter empty to estimate it from your data.')}</T>
      {quarters.map((q) => {
        const f = tax.filed[q];
        return (
          <View key={q} style={{ gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: c.line }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View>
                <T v="h3">Q{q}</T>
                {f?.box01 !== undefined && (
                  <T v="sub" style={{ fontSize: 12 }}>
                    {tr('Imported · income {x} to date', { x: formatEuro(f.box01) })}
                  </T>
                )}
              </View>
              {f && (
                <Pressable onPress={() => update(q, null)} accessibilityRole="button">
                  <T v="bold" color={c.accent} style={{ fontSize: 14 }}>
                    {tr('Clear')}
                  </T>
                </Pressable>
              )}
            </View>
            {(['box07', 'box15', 'box19'] as const).map((box) => (
              <View key={box} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <T v="sub" style={{ width: 56, fontSize: 14 }}>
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
    </Card>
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
          width: 40,
          height: 46,
          borderRadius: 14,
          borderWidth: 1.5,
          borderColor: negative ? c.danger : c.line,
          backgroundColor: negative ? c.danger : c.page,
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
