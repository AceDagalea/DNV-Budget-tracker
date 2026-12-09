import { useState } from 'react';
import { View } from 'react-native';

import { tr } from '../../i18n';
import { formatEuro } from '../../lib/money';
import { expensesCsv, invoicesCsv, quarterExpenses, quarterInvoices, quarterPackSheets, quarterSummaryHtml } from '../../lib/reports/quarterPack';
import type { QuarterPackArgs } from '../../lib/reports/quarterPack';
import type { SheetFormat } from '../../lib/budget';
import { yearSummary } from '../../lib/reports/yearSummary';
import { sharePdf, shareTextFile, shareXlsx } from '../../lib/share';
import type { Quarter } from '../../lib/tax/modelo130';
import { computeModelo303 } from '../../lib/tax/modelo303';
import { blockers, defaultPeriod, trackQuarter } from '../../lib/tax/tracker';
import { useBudget } from '../../state/BudgetContext';
import { Choice } from '../../ui/fields';
import { Card, OutlineButton, PrimaryButton, T, softBox } from '../../ui/kit';
import { Line } from '../../ui/rows';
import { useToast } from '../../ui/Toast';
import { useTheme } from '../../ui/theme';
import { QuarterPicker } from './QuarterPicker';

/** The year in numbers, and the quarter pack to send to the gestor. */
export function YearView() {
  const { c } = useTheme();
  const toast = useToast();
  const { data, tax, prefs, setPrefs } = useBudget();
  const today = new Date();
  const period = defaultPeriod(today);
  const year = period.year;
  const [quarter, setQuarter] = useState<Quarter>(period.quarter);
  const y = yearSummary(data, tax, year, today);
  const regime = tax.ivaRegime ?? 'general';
  const can130 = blockers(tax, year).length === 0;

  const format = prefs.sheetFormat ?? 'xlsx';
  const packArgs = (): QuarterPackArgs => ({
    businessName: data.business?.name ?? '',
    taxId: data.business?.taxId ?? '',
    year,
    quarter,
    m130: can130 ? trackQuarter(data, tax, year, quarter, today).result : undefined,
    m303: regime === 'general' ? computeModelo303(data, year, quarter, tax.ivaCarryIn ?? 0) : undefined,
    invoices: quarterInvoices(data, year, quarter),
    expenses: quarterExpenses(data, year, quarter),
    regime,
  });

  const pack = async () => {
    try {
      const args = packArgs();
      const tag = `${year}-${quarter}T`;
      await sharePdf(quarterSummaryHtml(args), `Resumen-${tag}.pdf`);
      if (format === 'xlsx') {
        await shareXlsx(quarterPackSheets(args), `Cuenta-${tag}.xlsx`);
      } else {
        await shareTextFile(invoicesCsv(args.invoices), `Facturas-${tag}.csv`, 'text/csv');
        await shareTextFile(expensesCsv(args.expenses, regime), `Gastos-${tag}.csv`, 'text/csv');
      }
    } catch {
      toast(tr('Couldn’t make the files'));
    }
  };

  const sheetOnly = () => shareXlsx(quarterPackSheets(packArgs()), `Cuenta-${year}-${quarter}T.xlsx`).catch(() => toast(tr('Couldn’t make the files')));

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
            <T v="bold" >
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
        <T v="sub">
          {tr(
            format === 'xlsx'
              ? 'A PDF summary with the 130 and 303 working, plus one Excel file with a summary sheet and sheets of your invoices and business expenses. It opens in Excel, Google Sheets and Numbers.'
              : 'A PDF summary with the 130 and 303 working, plus spreadsheets of your invoices and business expenses.',
          )}
        </T>
        <View style={{ backgroundColor: c.pine, borderRadius: 16, padding: 8 }}>
          <QuarterPicker value={quarter} onChange={setQuarter} />
        </View>
        <View style={{ gap: 6 }}>
          <T v="label">{tr('Spreadsheet format')}</T>
          <Choice<SheetFormat>
            options={[
              { value: 'xlsx', label: 'Excel (.xlsx)' },
              { value: 'csv', label: 'CSV' },
            ]}
            value={format}
            onChange={(v) => setPrefs({ sheetFormat: v })}
          />
        </View>
        <PrimaryButton label={tr('Share Q{q} pack', { q: quarter })} onPress={pack} />
      </View>
      <OutlineButton label={tr('Share Excel file only')} onPress={sheetOnly} />
      <OutlineButton label={tr('Share PDF summary only')} onPress={() => sharePdf(quarterSummaryHtml(packArgs()), `Resumen-${year}-${quarter}T.pdf`).catch(() => toast(tr('Couldn’t make the PDF')))} />
    </>
  );
}
