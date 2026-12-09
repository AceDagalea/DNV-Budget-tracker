/**
 * The quarter pack for the gestor: invoices and business expenses as an Excel workbook or CSV files
 * (Spanish format), plus a printable summary with the Modelo 130 and 303 estimates.
 */
import type { BudgetData, LineItem } from '../budget';
import type { Cents } from '../money';
import { categoryById } from '../categories';
import { invoiceTotals } from '../invoices/calc';
import type { Invoice } from '../invoices/types';
import { deductibleIva, irpfExpense, splitIva, taxDate } from '../tax/iva';
import type { IvaRegime } from '../tax/iva';
import type { Quarter } from '../tax/modelo130';
import type { Modelo130Result } from '../tax/modelo130';
import type { Modelo303Result } from '../tax/modelo303';
import { BOX_LABEL_303 } from '../tax/modelo303';
import { esDate, esEuro, esPlain, escapeHtml, toCsv } from './format';
import type { XCell, XSheet } from './xlsx';

export const quarterRange = (year: number, q: Quarter) => {
  const first = (q - 1) * 3 + 1;
  return { from: `${year}-${String(first).padStart(2, '0')}-01`, to: `${year}-${String(first + 2).padStart(2, '0')}-31`, months: [0, 1, 2].map((i) => `${year}-${String(first + i).padStart(2, '0')}`) };
};

const TREATMENT_ES: Record<Invoice['treatment'], string> = {
  standard: 'Sujeta',
  exempt: 'Exenta art. 20',
  euServices: 'No sujeta (UE, inversión sujeto pasivo)',
  nonEuServices: 'No sujeta (fuera UE)',
  reverseCharge: 'Inversión sujeto pasivo',
  euGoods: 'Entrega intracomunitaria',
  exportGoods: 'Exportación',
};

export function quarterInvoices(data: BudgetData, year: number, q: Quarter): Invoice[] {
  const { from, to } = quarterRange(year, q);
  return (data.invoices ?? [])
    .filter((i) => i.status !== 'draft' && taxDate(i) >= from && taxDate(i) <= to)
    .sort((a, b) => taxDate(a).localeCompare(taxDate(b)) || (a.fullNumber ?? '').localeCompare(b.fullNumber ?? ''));
}

/** Invoice table: header row, then one row per invoice. Euros, percentages and dates as typed cells. */
export function invoiceRows(invoices: Invoice[]): XCell[][] {
  const rows: XCell[][] = [
    ['Fecha', 'Número', 'Tipo', 'Cliente', 'NIF cliente', 'País', 'Base imponible', 'Tipo IVA', 'Cuota IVA', 'Retención %', 'Retención', 'Total factura', 'Tratamiento IVA', 'Estado', 'Cobrada'],
  ];
  for (const inv of invoices) {
    const t = invoiceTotals(inv);
    const rates = t.byRate.map((r) => `${r.rate}%`).join(' + ');
    rows.push([
      { date: taxDate(inv) },
      inv.fullNumber ?? '',
      inv.type,
      inv.client.name,
      inv.client.taxId,
      inv.client.country,
      { money: t.base },
      inv.treatment === 'standard' ? rates : '0%',
      { money: t.iva },
      { pct: inv.retencionPct },
      { money: t.retencion },
      { money: t.total },
      TREATMENT_ES[inv.treatment],
      inv.status === 'cancelled' ? 'Anulada' : 'Emitida',
      inv.paidDate ? { date: inv.paidDate } : '',
    ]);
  }
  return rows;
}

export const invoicesCsv = (invoices: Invoice[]): string => cellsToCsv(invoiceRows(invoices));

/** Category names for the gestor, who reads Spanish whatever the app language. */
export const CATEGORY_ES: Record<string, string> = {
  home: 'Hogar',
  food: 'Alimentación',
  transport: 'Transporte',
  bills: 'Suministros',
  health: 'Salud',
  work: 'Trabajo',
  fun: 'Ocio',
  other: 'Otros',
};

export type ExpenseRow = { month: string; item: LineItem };

export function quarterExpenses(data: BudgetData, year: number, q: Quarter): ExpenseRow[] {
  const out: ExpenseRow[] = [];
  for (const m of quarterRange(year, q).months) {
    const rec = data.months[m];
    if (!rec) continue;
    for (const item of [...rec.expenses, ...rec.oneOffs]) if (item.deductiblePercent) out.push({ month: m, item });
  }
  return out;
}

export function expenseRows(rows: ExpenseRow[], regime: IvaRegime): XCell[][] {
  const out: XCell[][] = [
    ['Fecha', 'Concepto', 'Proveedor', 'Categoría', 'Importe pagado', 'Tipo IVA', 'Base', 'Cuota IVA', '% afecto', 'Gasto deducible IRPF', 'IVA deducible'],
  ];
  for (const { month, item } of rows) {
    const { base, iva } = splitIva(item.amount, item.ivaRate);
    out.push([
      item.date ? { date: item.date } : { month },
      item.name,
      item.receipt?.shop ?? '',
      CATEGORY_ES[categoryById(item.category).id] ?? categoryById(item.category).label,
      { money: item.amount },
      item.ivaRate !== undefined ? `${item.ivaRate}%` : '',
      { money: base },
      { money: iva },
      { pct: item.deductiblePercent ?? 0 },
      { money: irpfExpense(item, regime) },
      { money: regime === 'general' ? deductibleIva(item).iva : 0 },
    ]);
  }
  return out;
}

export const expensesCsv = (rows: ExpenseRow[], regime: IvaRegime): string => cellsToCsv(expenseRows(rows, regime));

/** Typed cells to the Spanish CSV the pack has always used: 1234,56 for euros, 21% / 21 for rates, DD/MM/YYYY. */
function cellsToCsv(rows: XCell[][]): string {
  return toCsv(
    rows.map((r) =>
      r.map((c) => {
        if (c === null || c === undefined) return '';
        if (typeof c === 'string' || typeof c === 'number') return c;
        if ('money' in c) return esPlain(c.money);
        if ('date' in c) return esDate(c.date);
        if ('pct' in c) return c.pct;
        if ('month' in c) return `${c.month.slice(5, 7)}/${c.month.slice(0, 4)}`;
        return c.text;
      }),
    ),
  );
}

const LABEL_ES_303: Record<string, string> = {
  '150': 'Base 0%', '152': 'Cuota 0%', '01': 'Base 4%', '03': 'Cuota 4%', '04': 'Base 10%', '06': 'Cuota 10%', '07': 'Base 21%', '09': 'Cuota 21%',
  '14': 'Modificación de bases', '15': 'Modificación de cuotas', '27': 'Total cuota devengada', '28': 'Base operaciones interiores corrientes',
  '29': 'Cuota deducible operaciones interiores corrientes', '45': 'Total a deducir', '46': 'Resultado régimen general', '59': 'Entregas intracomunitarias de bienes y servicios',
  '60': 'Exportaciones', '120': 'No sujetas por reglas de localización', '122': 'Inversión del sujeto pasivo', '110': 'Cuotas a compensar de periodos anteriores',
  '78': 'Cuotas a compensar aplicadas', '87': 'Cuotas pendientes para periodos posteriores', '71': 'Resultado de la liquidación',
};

/** Modelo 130 boxes for the summary: [box, Spanish label, amount]. */
function boxes130(m: Modelo130Result): [string, string, Cents][] {
  return [
    ['01', 'Ingresos computables', m.box01],
    ['02', 'Gastos fiscalmente deducibles', m.box02],
    ['03', 'Rendimiento neto', m.box03],
    ['04', `${m.rate}% de 03`, m.box04],
    ['05', 'Pagos fraccionados anteriores', m.box05],
    ['06', 'Retenciones e ingresos a cuenta', m.box06],
    ['07', 'Diferencia', m.box07],
    ['13', 'Minoración art. 110.3.c RIRPF', m.box13],
    ['14', 'Diferencia', m.box14],
    ['15', 'Resultados negativos anteriores', m.box15],
    ['19', 'Resultado', m.box19],
  ];
}

/** Modelo 303 boxes that have an amount, then the result (box 71). */
function boxes303(m: Modelo303Result): [string, string, Cents][] {
  return [...BOX_LABEL_303.filter(([k]) => k !== '71' && m.boxes[k]).map(([k]): [string, string, Cents] => [k, LABEL_ES_303[k] ?? k, m.boxes[k]]), ['71', LABEL_ES_303['71'], m.result]];
}

export type QuarterPackArgs = {
  businessName: string;
  taxId: string;
  year: number;
  quarter: Quarter;
  m130?: Modelo130Result;
  m303?: Modelo303Result;
  invoices: Invoice[];
  expenses: ExpenseRow[];
  regime: IvaRegime;
};

/** The quarter pack as one Excel workbook: a summary sheet with the 130 and 303 boxes, then invoices and expenses. */
export function quarterPackSheets(args: QuarterPackArgs): XSheet[] {
  const { year, quarter } = args;
  const sum = (rows: XCell[][], col: number) => rows.slice(1).reduce((t, r) => t + ((r[col] as { money: Cents }).money ?? 0), 0);
  const inv = invoiceRows(args.invoices);
  // Totals leave out cancelled invoices (anuladas); they stay listed on the Facturas sheet.
  const live = invoiceRows(args.invoices.filter((i) => i.status !== 'cancelled'));
  const exp = expenseRows(args.expenses, args.regime);
  const summary: XCell[][] = [
    [{ text: `Resumen ${quarter}T ${year}`, bold: true }],
    [[args.businessName, args.taxId ? `NIF ${args.taxId}` : ''].filter(Boolean).join(' · ')],
    ['Preparado con Cuenta. Estimaciones, revisar antes de presentar.'],
  ];
  const section = (title: string, rows: [string, string, Cents][], total: string) => {
    summary.push([], [{ text: title, bold: true }], [{ text: 'Casilla', bold: true }, { text: 'Concepto', bold: true }, { text: 'Importe', bold: true }]);
    for (const [k, l, v] of rows) summary.push(k === total ? [{ text: k, bold: true }, { text: l, bold: true }, { money: v, bold: true }] : [k, l, { money: v }]);
  };
  if (args.m130) section(`Modelo 130 · ${quarter}T ${year} (estimación)`, boxes130(args.m130), '19');
  if (args.m303) section(`Modelo 303 · ${quarter}T ${year} (estimación)`, boxes303(args.m303), '71');
  summary.push(
    [],
    [{ text: 'Totales del trimestre', bold: true }],
    ['', `Facturas emitidas (${live.length - 1}): base imponible`, { money: sum(live, 6) }],
    ['', 'Facturas emitidas: cuota IVA', { money: sum(live, 8) }],
    ['', 'Facturas emitidas: retenciones', { money: sum(live, 10) }],
    ['', `Gastos de la actividad (${args.expenses.length}): gasto deducible IRPF`, { money: sum(exp, 9) }],
    ['', 'Gastos de la actividad: IVA deducible', { money: sum(exp, 10) }],
  );
  return [
    { name: 'Resumen', rows: summary, header: false, widths: [10, 52, 16] },
    { name: 'Facturas', rows: inv },
    { name: 'Gastos', rows: exp },
  ];
}

export function quarterSummaryHtml(args: QuarterPackArgs): string {
  const { year, quarter } = args;
  const box = (k: string, label: string, v: number) => `<tr><td class="k">${k}</td><td>${escapeHtml(label)}</td><td class="n">${esEuro(v)}</td></tr>`;
  const m130 = args.m130
    ? `<h2>Modelo 130 · ${quarter}T ${year} (estimación)</h2><table>${boxes130(args.m130)
        .map(([k, l, v]) => box(k, l, v))
        .join('')}</table>`
    : '';
  const m303 = args.m303
    ? `<h2>Modelo 303 · ${quarter}T ${year} (estimación)</h2><table>${boxes303(args.m303)
        .map(([k, l, v]) => box(k, l, v))
        .join('')}</table>`
    : '';
  const invRows = args.invoices
    .map((i) => {
      const t = invoiceTotals(i);
      return `<tr><td>${esDate(taxDate(i))}</td><td>${escapeHtml(i.fullNumber ?? '')}</td><td>${escapeHtml(i.client.name)}</td><td class="n">${esEuro(t.base)}</td><td class="n">${esEuro(t.iva)}</td><td class="n">${esEuro(t.retencion)}</td><td class="n">${esEuro(t.total)}</td></tr>`;
    })
    .join('');
  const expRows = args.expenses
    .map(({ month, item }) => `<tr><td>${item.date ? esDate(item.date) : month}</td><td>${escapeHtml(item.name)}</td><td class="n">${esEuro(item.amount)}</td><td class="n">${item.deductiblePercent}%</td><td class="n">${esEuro(irpfExpense(item, args.regime))}</td><td class="n">${esEuro(args.regime === 'general' ? deductibleIva(item).iva : 0)}</td></tr>`)
    .join('');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"/><style>
  body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #1d2433; font-size: 10pt; }
  h1 { font-size: 18pt; margin-bottom: 1mm; } h2 { font-size: 12.5pt; margin-top: 7mm; }
  table { width: 100%; border-collapse: collapse; } td, th { border-bottom: 1px solid #e5e1d8; padding: 1.6mm 1mm; text-align: left; }
  th { font-size: 8pt; text-transform: uppercase; color: #6b7280; } .n { text-align: right; white-space: nowrap; } .k { width: 10mm; color: #6b7280; }
  .muted { color: #6b7280; }
</style></head><body>
<h1>Resumen ${quarter}T ${year}</h1>
<div class="muted">${escapeHtml(args.businessName)} · NIF ${escapeHtml(args.taxId)} · Preparado con Cuenta. Estimaciones, revisar antes de presentar.</div>
${m130}${m303}
<h2>Facturas emitidas (${args.invoices.length})</h2>
<table><tr><th>Fecha</th><th>Número</th><th>Cliente</th><th class="n">Base</th><th class="n">IVA</th><th class="n">Retención</th><th class="n">Total</th></tr>${invRows}</table>
<h2>Gastos de la actividad (${args.expenses.length})</h2>
<table><tr><th>Fecha</th><th>Concepto</th><th class="n">Pagado</th><th class="n">Afecto</th><th class="n">Gasto IRPF</th><th class="n">IVA deducible</th></tr>${expRows}</table>
</body></html>`;
}
