import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AmountField, Card, Choice, Field, SwitchRow } from '../../components/Controls';
import { colors } from '../../components/theme';
import { monthLabel } from '../../lib/budget';
import { formatEuro } from '../../lib/money';
import { FiledQuarter, Quarter, SUPPORTED_YEAR, filingWindow } from '../../lib/tax/modelo130';
import { TaxSettings, YesNoUnsure, blockers, defaultPeriod, trackQuarter } from '../../lib/tax/tracker';
import { useBudget } from '../../state/BudgetContext';

const yesNo = [
  { value: 'no' as const, label: 'No' },
  { value: 'yes' as const, label: 'Yes' },
  { value: 'unsure' as const, label: 'Not sure' },
];

export default function TaxTab() {
  const { data, tax, setTax, ready } = useBudget();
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

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.kicker}>Modelo 130 · estimación directa · {year}</Text>
      <Choice
        label="Quarter"
        options={([1, 2, 3, 4] as Quarter[]).map((q) => ({ value: String(q), label: `Q${q}` }))}
        value={String(quarter)}
        onChange={(v) => setQuarter(Number(v) as Quarter)}
      />

      {blocked.length > 0 && (
        <View style={styles.blockers}>
          {blocked.map((b) => (
            <View key={b.title}>
              <Text style={styles.blockerTitle}>{b.title}</Text>
              <Text style={styles.blockerText}>{b.detail}</Text>
            </View>
          ))}
        </View>
      )}

      {track && (
        <View style={{ height: 16 }} />
      )}
      {track && (
        <Card>
          <View>
            <Text style={styles.resultLabel}>
              Estimated to pay for Q{quarter} {year} {running ? 'so far' : ''}
            </Text>
            <Text style={styles.big}>{formatEuro(track.result.toPay)}</Text>
            {track.result.toDeductLater > 0 && (
              <Text style={styles.note}>
                Negative result: {formatEuro(track.result.toDeductLater)} can be deducted in a later quarter.
              </Text>
            )}
            {quarter === 4 && track.result.box19 < 0 && (
              <Text style={styles.note}>A negative Q4 result is settled in the annual tax return (Renta).</Text>
            )}
            <Text style={styles.meta}>
              Based on your data for January–{monthLabel(track.months[track.months.length - 1])}.
              {running ? ' Updates as you add income and expenses.' : ''} File between {filingWindow(year, quarter)}.
            </Text>
          </View>

          <View style={styles.lines}>
            <Line label="Autónomo income this year" value={track.income} />
            <Line label="Deductible expenses" value={-track.expenses} />
            <Line label="Hard-to-justify allowance" value={-track.result.allowance} />
            <Line label={`Net profit × ${Math.round(track.result.rate * 100)}%`} value={track.result.box04} strong />
            <Line label="Paid in earlier quarters" value={-track.result.box05} />
            {track.result.box06 > 0 && <Line label="Retenciones" value={-track.result.box06} />}
            {track.result.box13 > 0 && <Line label="Low-income reduction" value={-track.result.box13} />}
            {track.result.box15 > 0 && <Line label="Earlier negative results" value={-track.result.box15} />}
          </View>

          {(track.missingMonths.length > 0 || track.prevYearUnsure || track.previousSources.includes('estimated')) && (
            <View style={styles.warnings}>
              {track.missingMonths.length > 0 && (
                <Text style={styles.warning}>
                  No data for {track.missingMonths.map((m) => monthLabel(m).split(' ')[0]).join(', ')}. Add those months
                  in History, or they count as zero.
                </Text>
              )}
              {track.previousSources.includes('estimated') && (
                <Text style={styles.warning}>
                  Earlier quarters are estimated from your data. Enter what you actually filed below for an exact result.
                </Text>
              )}
              {track.prevYearUnsure && (
                <Text style={styles.warning}>
                  Last year&apos;s profit isn&apos;t set, so no low-income reduction is applied.
                </Text>
              )}
            </View>
          )}

          <Pressable onPress={() => setShowBoxes(!showBoxes)} accessibilityRole="button">
            <Text style={styles.link}>{showBoxes ? 'Hide' : 'Show'} the form, box by box</Text>
          </Pressable>
          {showBoxes && <Boxes r={track.result} />}
        </Card>
      )}

      {!track && <View style={{ height: 16 }} />}
      <Settings tax={tax} setTax={setTax} incomeNames={incomeNames} />
      {quarter > 1 && <FiledQuarters tax={tax} setTax={setTax} upTo={quarter} />}

      <Text style={styles.disclaimer}>
        Estimate only, not tax advice. Based on the Tax Agency&apos;s Modelo 130 instructions and Real Decreto-ley
        43/2026 (10% / €3,000 allowance in Q4 2026). Amounts should exclude IVA. Check with your gestor before filing.
      </Text>
    </ScrollView>
  );
}

function Line({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <Text style={[styles.lineLabel, strong && styles.strong]}>{label}</Text>
      <Text style={[styles.lineValue, strong && styles.strong]}>{formatEuro(value)}</Text>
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
    <View style={styles.boxes}>
      <Text style={styles.help}>{r.allowanceRule}. Box 02 includes it.</Text>
      {rows.map(([n, label, v]) => (
        <View key={n} style={styles.boxRow}>
          <Text style={styles.boxNum}>{n}</Text>
          <Text style={styles.boxLabel}>{label}</Text>
          <Text style={styles.boxValue}>{formatEuro(v)}</Text>
        </View>
      ))}
    </View>
  );
}

function Settings({
  tax,
  setTax,
  incomeNames,
}: {
  tax: TaxSettings;
  setTax: (u: Partial<TaxSettings>) => void;
  incomeNames: string[];
}) {
  const prevKind = tax.prevYear.kind;
  return (
    <Card title="Tax setup">
      <Field label="Which income is your autónomo income?" help="Only this income counts toward Modelo 130.">
        {incomeNames.length === 0 ? (
          <Text style={styles.help}>Add your income on the Budget tab first.</Text>
        ) : (
          <Choice
            label="Autónomo income"
            options={incomeNames.map((n) => ({ value: n, label: n }))}
            value={tax.autonomoIncome}
            onChange={(v) => setTax({ autonomoIncome: v })}
          />
        )}
      </Field>

      <Field label="Method" help="Most autónomos use estimación directa simplificada.">
        <Choice
          label="Method"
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
        label="Last year's net activity profit"
        help="Your 2025 rendimiento neto from the activity. €12,000 or less lowers each payment by €25–€100."
      >
        <Choice
          label="Last year"
          options={[
            { value: 'amount', label: 'Enter amount' },
            { value: 'none', label: 'No activity last year' },
            { value: 'unsure', label: 'Not sure' },
          ]}
          value={prevKind}
          onChange={(v) =>
            setTax({
              prevYear:
                v === 'amount'
                  ? { kind: 'amount', amount: tax.prevYear.kind === 'amount' ? tax.prevYear.amount : 0 }
                  : { kind: v },
            })
          }
        />
        {tax.prevYear.kind === 'amount' && (
          <AmountField
            label="Last year's net profit"
            value={tax.prevYear.amount}
            onChange={(v) => setTax({ prevYear: { kind: 'amount', amount: v ?? 0 } })}
          />
        )}
      </Field>

      <Field
        label="Retenciones so far this year"
        help="Tax your clients withheld on your invoices. Usually €0 for foreign clients."
      >
        <AmountField label="Retenciones" value={tax.retenciones} onChange={(v) => setTax({ retenciones: v ?? 0 })} />
      </Field>

      <SwitchRow
        label="I chose the art. 26 reduction instead of the hard-to-justify allowance"
        value={tax.art26Reduction}
        onChange={(v) => setTax({ art26Reduction: v })}
      />

      <Field label="Reduced 8% rate" help="Only for activity in Ceuta or Melilla, or La Palma in Q3–Q4 2026.">
        <Choice
          label="Reduced rate"
          options={[
            { value: 'none', label: 'No' },
            { value: 'ceutaMelilla', label: 'Ceuta / Melilla' },
            { value: 'laPalma', label: 'La Palma' },
          ]}
          value={tax.reducedRate}
          onChange={(v) => setTax({ reducedRate: v })}
        />
      </Field>

      <Text style={styles.subhead}>Can the app calculate your case?</Text>
      <Question
        label="Is your activity agricultural, livestock, forestry or fishing?"
        value={tax.agricultural}
        onChange={(v) => setTax({ agricultural: v })}
      />
      <Question
        label="Did you register as autónomo after March this year?"
        value={tax.startedAfterQ1}
        onChange={(v) => setTax({ startedAfterQ1: v })}
      />
      <Question
        label="Was at least 70% of last year's professional income subject to retención?"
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
      <Choice label={label} options={yesNo} value={value} onChange={onChange} />
    </Field>
  );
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
  const quarters = ([1, 2, 3] as const).filter((q) => q < upTo);
  const update = (q: 1 | 2 | 3, patch: Partial<FiledQuarter> | null) => {
    const filed = { ...tax.filed };
    if (patch === null) delete filed[q];
    else filed[q] = { box07: 0, box15: 0, box16: 0, box19: 0, ...filed[q], ...patch };
    setTax({ filed });
  };
  return (
    <Card title="Already filed this year">
      <Text style={styles.help}>
        Copy boxes 07, 15 and 19 from the Modelo 130 forms you filed. Leave a quarter empty to estimate it from your data.
      </Text>
      {quarters.map((q) => {
        const f = tax.filed[q];
        return (
          <View key={q} style={styles.filedQuarter}>
            <View style={styles.line}>
              <Text style={styles.label}>Q{q}</Text>
              {f && (
                <Pressable onPress={() => update(q, null)} accessibilityRole="button">
                  <Text style={styles.link}>Clear</Text>
                </Pressable>
              )}
            </View>
            {(['box07', 'box15', 'box19'] as const).map((box) => (
              <View key={box} style={styles.filedRow}>
                <Text style={styles.filedLabel}>Box {box.slice(3)}</Text>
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
function SignedAmount({
  value,
  onChange,
  label,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  label: string;
}) {
  const negative = value !== null && value < 0;
  return (
    <View style={styles.signedRow}>
      <Pressable
        onPress={() => value !== null && onChange(-value)}
        style={[styles.signButton, negative && styles.signActive]}
        accessibilityRole="button"
        accessibilityLabel={`${label}: switch sign`}
      >
        <Text style={[styles.signText, negative && { color: '#fff' }]}>{negative ? '−' : '+'}</Text>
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

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 0 },
  kicker: { fontSize: 14, color: colors.muted, marginBottom: 8 },
  blockers: {
    backgroundColor: '#FEF3C7',
    borderRadius: 14,
    padding: 16,
    marginTop: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  blockerTitle: { fontSize: 15, fontWeight: '600', color: '#78350F' },
  blockerText: { fontSize: 14, color: '#78350F' },
  resultLabel: { fontSize: 15, color: colors.muted, marginTop: 0 },
  big: { fontSize: 36, fontWeight: '700', color: colors.text, marginVertical: 4, fontVariant: ['tabular-nums'] },
  note: { fontSize: 14, color: colors.positive },
  meta: { fontSize: 13, color: colors.muted, marginTop: 4 },
  lines: { gap: 4 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  lineLabel: { fontSize: 14, color: colors.muted, flexShrink: 1, marginRight: 8 },
  lineValue: { fontSize: 14, color: colors.muted, fontVariant: ['tabular-nums'] },
  strong: { color: colors.text, fontWeight: '600' },
  warnings: { gap: 6, backgroundColor: colors.bg, borderRadius: 10, padding: 10 },
  warning: { fontSize: 13, color: colors.text },
  link: { fontSize: 15, color: colors.primary, fontWeight: '500' },
  boxes: { gap: 6 },
  boxRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  boxNum: { width: 24, fontSize: 13, color: colors.muted, fontVariant: ['tabular-nums'] },
  boxLabel: { flex: 1, fontSize: 13, color: colors.text },
  boxValue: { fontSize: 13, color: colors.text, fontVariant: ['tabular-nums'] },
  help: { fontSize: 13, color: colors.muted },
  label: { fontSize: 16, color: colors.text, fontWeight: '500' },
  subhead: { fontSize: 15, fontWeight: '600', color: colors.text, marginTop: 4 },
  filedQuarter: { gap: 8, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  filedRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  filedLabel: { width: 56, fontSize: 14, color: colors.muted },
  signedRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  signButton: {
    width: 36,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signActive: { backgroundColor: colors.negative, borderColor: colors.negative },
  signText: { fontSize: 18, color: colors.text },
  disclaimer: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 4 },
});
