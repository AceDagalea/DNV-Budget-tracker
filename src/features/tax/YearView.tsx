import { useState } from 'react';
import { View } from 'react-native';

import { tr } from '../../i18n';
import { formatEuro } from '../../lib/money';
import { expensesCsv, invoicesCsv, quarterExpenses, quarterInvoices, quarterSummaryHtml } from '../../lib/reports/quarterPack';
import { yearSummary } from '../../lib/reports/yearSummary';
import { sharePdf, shareTextFile } from '../../lib/share';
import type { Quarter } from '../../lib/tax/modelo130';
import { computeModelo303 } from '../../lib/tax/modelo303';
import { blockers, defaultPeriod, trackQuarter } from '../../lib/tax/tracker';
import { useBudget } from '../../state/BudgetContext';
import { Card, OutlineButton, PrimaryButton, T, softBox } from '../../ui/kit';
import { Line } from '../../ui/rows';
import { useToast } from '../../ui/Toast';
import { useTheme } from '../../ui/theme';
import { QuarterPicker } from './QuarterPicker';

/** The year in numbers, and the quarter pack to send to the gestor. */
export function YearView() {
  const { c } = useTheme();
  const toast = useToast();
  const { data, tax } = useBudget();
  const today = new Date();
  const period = defaultPeriod(today);
  const year = period.year;
  const [quarter, setQuarter] = useState<Quarter>(period.quarter);
  const y = yearSummary(data, tax, year, today);
  const regime = tax.ivaRegime ?? 'general';
  const can130 = blockers(tax, year).length === 0;

  const pack = async () => {
    try {
      const inv = quarterInvoices(data, year, quarter);
      const exp = quarterExpenses(data, year, quarter);
      const tag = `${year}-${quarter}T`;
      await sharePdf(
        quarterSummaryHtml({
          businessName: data.business?.name ?? '',
          taxId: data.business?.taxId ?? '',
          year,
          quarter,
          m130: can130 ? trackQuarter(data, tax, year, quarter, today).result : undefined,
          m303: regime === 'general' ? computeModelo303(data, year, quarter, tax.ivaCarryIn ?? 0) : undefined,
          invoices: inv,
          expenses: exp,
          regime,
        }),
        `Resumen-${tag}.pdf`,
      );
      await shareTextFile(invoicesCsv(inv), `Facturas-${tag}.csv`, 'text/csv');
      await shareTextFile(expensesCsv(exp, regime), `Gastos-${tag}.csv`, 'text/csv');
    } catch {
      toast(tr('Couldn’t make the files'));
    }
  };

  return (
    <>
      <Card style={{ gap: 4 }}>
        <T v="label" style={{ marginBottom: 4 }}>
          {tr('{year} so far', { year })}
        </T>
        <Line label={tr('Activity income')} value={formatEuro(y.income)} />
        <Line label={tr('Deductible expenses')} value={formatEuro(-y.expenses)} />
        <Line label={tr('Net profit')} value={formatEuro(y.net)} bold />
        <Line label={tr('Retenciones by clients')} value={formatEuro(y.retenciones)} />
        <Line label={tr('Modelo 130 payments')} value={formatEuro(y.paid130.reduce((a, b) => a + b, 0))} />
        {regime === 'general' && (
          <>
            <Line label={tr('IVA charged')} value={formatEuro(y.ivaCharged)} />
            <Line label={tr('IVA deducted')} value={formatEuro(-y.ivaDeducted)} />
          </>
        )}
        <T v="sub" style={{ marginTop: 6 }}>
          {tr('These are the figures your gestor needs for the Renta (Modelo 100) and the yearly IVA summary (Modelo 390).')}
        </T>
      </Card>

      <Card style={{ gap: 6 }}>
        <T v="label">{tr('By quarter')}</T>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T v="bold" style={{ fontSize: 14 }}>
              Q{i + 1}
            </T>
            <T v="sub">
              130: {formatEuro(y.paid130[i])}
              {regime === 'general' ? ` · 303: ${formatEuro(y.results303[i])}` : ''}
            </T>
          </View>
        ))}
      </Card>

      <View style={[softBox(c, c.accentSoft), { gap: 10 }]}>
        <T v="bold">{tr('Quarter pack for your gestor')}</T>
        <T v="sub">{tr('A PDF summary with the 130 and 303 working, plus spreadsheets of your invoices and business expenses.')}</T>
        <View style={{ backgroundColor: c.pine, borderRadius: 16, padding: 8 }}>
          <QuarterPicker value={quarter} onChange={setQuarter} />
        </View>
        <PrimaryButton label={tr('Share Q{q} pack', { q: quarter })} onPress={pack} />
      </View>
      <OutlineButton label={tr('Share PDF summary only')} onPress={() => sharePdf(quarterSummaryHtml({ businessName: data.business?.name ?? '', taxId: data.business?.taxId ?? '', year, quarter, m130: can130 ? trackQuarter(data, tax, year, quarter, today).result : undefined, m303: regime === 'general' ? computeModelo303(data, year, quarter, tax.ivaCarryIn ?? 0) : undefined, invoices: quarterInvoices(data, year, quarter), expenses: quarterExpenses(data, year, quarter), regime }), `Resumen-${year}-${quarter}T.pdf`).catch(() => toast(tr('Couldn’t make the PDF')))} />
    </>
  );
}
