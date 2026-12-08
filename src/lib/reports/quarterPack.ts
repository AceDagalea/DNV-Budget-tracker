/**
 * The quarter pack for the gestor: invoices and business expenses as spreadsheets (CSV, Spanish
 * format) plus a printable summary with the Modelo 130 and 303 estimates.
 */
import type { BudgetData, LineItem } from '../budget';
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

export function invoicesCsv(invoices: Invoice[]): string {
  const rows: (string | number)[][] = [
    ['Fecha', 'Número', 'Tipo', 'Cliente', 'NIF cliente', 'País', 'Base imponible', 'Tipo IVA', 'Cuota IVA', 'Retención %', 'Retención', 'Total factura', 'Tratamiento IVA', 'Estado', 'Cobrada'],
  ];
  for (const inv of invoices) {
    const t = invoiceTotals(inv);
    const rates = t.byRate.map((r) => `${r.rate}%`).join(' + ');
    rows.push([
      esDate(taxDate(inv)),
      inv.fullNumber ?? '',
      inv.type,
      inv.client.name,
      inv.client.taxId,
      inv.client.country,
      esPlain(t.base),
      inv.treatment === 'standard' ? rates : '0%',
      esPlain(t.iva),
      inv.retencionPct,
      esPlain(t.retencion),
      esPlain(t.total),
      TREATMENT_ES[inv.treatment],
      inv.status === 'cancelled' ? 'Anulada' : 'Emitida',
      inv.paidDate ? esDate(inv.paidDate) : '',
    ]);
  }
  return toCsv(rows);
}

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

export function expensesCsv(rows: ExpenseRow[], regime: IvaRegime): string {
  const out: (string | number)[][] = [
    ['Fecha', 'Concepto', 'Proveedor', 'Categoría', 'Importe pagado', 'Tipo IVA', 'Base', 'Cuota IVA', '% afecto', 'Gasto deducible IRPF', 'IVA deducible'],
  ];
  for (const { month, item } of rows) {
    const { base, iva } = splitIva(item.amount, item.ivaRate);
    out.push([
      item.date ? esDate(item.date) : `${month.slice(5, 7)}/${month.slice(0, 4)}`,
      item.name,
      item.receipt?.shop ?? '',
      categoryById(item.category).label,
      esPlain(item.amount),
      item.ivaRate !== undefined ? `${item.ivaRate}%` : '',
      esPlain(base),
      esPlain(iva),
      item.deductiblePercent ?? 0,
      esPlain(irpfExpense(item, regime)),
      esPlain(regime === 'general' ? deductibleIva(item).iva : 0),
    ]);
  }
  return toCsv(out);
}

export function quarterSummaryHtml(args: {
  businessName: string;
  taxId: string;
  year: number;
  quarter: Quarter;
  m130?: Modelo130Result;
  m303?: Modelo303Result;
  invoices: Invoice[];
  expenses: ExpenseRow[];
  regime: IvaRegime;
}): string {
  const { year, quarter } = args;
  const box = (k: string, label: string, v: number) => `<tr><td class="k">${k}</td><td>${escapeHtml(label)}</td><td class="n">${esEuro(v)}</td></tr>`;
  const m130 = args.m130
    ? `<h2>Modelo 130 · ${quarter}T ${year} (estimación)</h2><table>${[
        ['01', 'Ingresos computables', args.m130.box01],
        ['02', 'Gastos fiscalmente deducibles', args.m130.box02],
        ['03', 'Rendimiento neto', args.m130.box03],
        ['04', `${args.m130.rate}% de 03`, args.m130.box04],
        ['05', 'Pagos fraccionados anteriores', args.m130.box05],
        ['06', 'Retenciones e ingresos a cuenta', args.m130.box06],
        ['07', 'Diferencia', args.m130.box07],
        ['13', 'Minoración art. 110.3.c RIRPF', args.m130.box13],
        ['14', 'Diferencia', args.m130.box14],
        ['15', 'Resultados negativos anteriores', args.m130.box15],
        ['19', 'Resultado', args.m130.box19],
      ]
        .map(([k, l, v]) => box(k as string, l as string, v as number))
        .join('')}</table>`
    : '';
  const LABEL_ES: Record<string, string> = {
    '150': 'Base 0%', '152': 'Cuota 0%', '01': 'Base 4%', '03': 'Cuota 4%', '04': 'Base 10%', '06': 'Cuota 10%', '07': 'Base 21%', '09': 'Cuota 21%',
    '14': 'Modificación de bases', '15': 'Modificación de cuotas', '27': 'Total cuota devengada', '28': 'Base operaciones interiores corrientes',
    '29': 'Cuota deducible operaciones interiores corrientes', '45': 'Total a deducir', '46': 'Resultado régimen general', '59': 'Entregas intracomunitarias de bienes y servicios',
    '60': 'Exportaciones', '120': 'No sujetas por reglas de localización', '122': 'Inversión del sujeto pasivo', '110': 'Cuotas a compensar de periodos anteriores',
    '78': 'Cuotas a compensar aplicadas', '87': 'Cuotas pendientes para periodos posteriores', '71': 'Resultado de la liquidación',
  };
  const m303 = args.m303
    ? `<h2>Modelo 303 · ${quarter}T ${year} (estimación)</h2><table>${BOX_LABEL_303.filter(([k]) => args.m303!.boxes[k])
        .map(([k]) => box(k, LABEL_ES[k] ?? k, args.m303!.boxes[k]))
        .join('')}${box('71', LABEL_ES['71'], args.m303.result)}</table>`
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
