/**
 * Everything in the app as a spreadsheet the person can open in Excel or Google Sheets: a month-by-month
 * summary, every income and expense, invoices and savings goals. Labels follow the app language.
 */
import { tr } from '../../i18n';
import type { BudgetData } from '../budget';
import { history } from '../budget';
import { categoryById } from '../categories';
import { CATEGORY_ES, invoiceRows } from './quarterPack';
import type { XCell, XSheet } from './xlsx';

/** English column names for the invoice sheet, which the gestor pack writes in Spanish. */
const INVOICE_HEADERS_EN: Record<string, string> = {
  Fecha: 'Date',
  Número: 'Number',
  Tipo: 'Type',
  Cliente: 'Client',
  'NIF cliente': 'Client tax ID',
  País: 'Country',
  'Base imponible': 'Taxable base',
  'Tipo IVA': 'IVA rate',
  'Cuota IVA': 'IVA',
  'Retención %': 'Retención %',
  Retención: 'Retención',
  'Total factura': 'Invoice total',
  'Tratamiento IVA': 'IVA treatment',
  Estado: 'Status',
  Cobrada: 'Paid on',
};

export function allDataSheets(data: BudgetData, lang: 'es' | 'en'): XSheet[] {
  const months = history(data).reverse();
  const summary: XCell[][] = [
    [tr('Month'), tr('Income'), tr('Fixed bills'), tr('One-off spending'), tr('Left over'), tr('Saved so far'), tr('Business expenses')],
  ];
  for (const m of months) {
    summary.push([
      { month: m.month },
      { money: m.income },
      { money: m.expenses },
      { money: m.oneOff },
      { money: m.leftover },
      { money: m.cumulativeSavings },
      { money: m.deductible },
    ]);
  }
  if (months.length > 1) {
    const total = (k: 'income' | 'expenses' | 'oneOff' | 'leftover' | 'deductible') => ({
      money: months.reduce((t, m) => t + m[k], 0),
      bold: true,
    });
    summary.push([
      { text: tr('Total'), bold: true },
      total('income'),
      total('expenses'),
      total('oneOff'),
      total('leftover'),
      '',
      total('deductible'),
    ]);
  }

  const entries: XCell[][] = [
    [
      tr('Month'),
      tr('Date'),
      tr('Kind'),
      tr('Name'),
      tr('Category'),
      tr('Amount'),
      tr('Paid from'),
      tr('Business use'),
      tr('IVA rate'),
      tr('Shop'),
    ],
  ];
  const kinds: ['incomes' | 'expenses' | 'oneOffs', string][] = [
    ['incomes', tr('Income')],
    ['expenses', tr('Fixed bill')],
    ['oneOffs', tr('One-off')],
  ];
  for (const key of Object.keys(data.months).sort()) {
    const rec = data.months[key];
    for (const [list, label] of kinds) {
      for (const item of rec[list] ?? []) {
        entries.push([
          { month: key },
          item.date ? { date: item.date } : '',
          label,
          item.name,
          list === 'incomes' ? '' : lang === 'es' ? CATEGORY_ES[categoryById(item.category).id] : categoryById(item.category).label,
          { money: item.amount },
          list === 'incomes' ? '' : (item.paidFrom ?? tr('Shared')),
          item.deductiblePercent ? { pct: item.deductiblePercent } : '',
          item.ivaRate !== undefined ? { pct: item.ivaRate } : '',
          item.receipt?.shop ?? '',
        ]);
      }
    }
  }

  const sheets: XSheet[] = [
    { name: tr('Months'), rows: summary },
    { name: tr('Entries'), rows: entries },
  ];

  const invoices = (data.invoices ?? []).filter((i) => i.status !== 'draft');
  if (invoices.length) {
    const rows = invoiceRows([...invoices].sort((a, b) => (a.operationDate || a.issueDate).localeCompare(b.operationDate || b.issueDate)));
    if (lang === 'en') rows[0] = rows[0].map((h) => (typeof h === 'string' ? (INVOICE_HEADERS_EN[h] ?? h) : h));
    sheets.push({ name: tr('Invoices'), rows });
  }

  if (data.goals?.length) {
    const goals: XCell[][] = [[tr('Goal'), tr('Target amount'), tr('Saved'), tr('Still to save'), tr('Target month')]];
    for (const g of data.goals)
      goals.push([
        g.name,
        { money: g.target },
        { money: g.saved },
        { money: Math.max(0, g.target - g.saved) },
        g.by ? { month: g.by } : '',
      ]);
    sheets.push({ name: tr('Goals'), rows: goals });
  }
  return sheets;
}
