/**
 * Year in numbers for the Renta (Modelo 100) and the annual IVA summary (Modelo 390).
 */
import type { BudgetData } from '../budget';
import type { Cents } from '../money';
import { invoiceIncome, irpfExpense } from '../tax/iva';
import type { Quarter } from '../tax/modelo130';
import { computeModelo303 } from '../tax/modelo303';
import { TaxSettings, retencionesUpTo, trackQuarter } from '../tax/tracker';

export type YearSummary = {
  year: number;
  income: Cents;
  expenses: Cents;
  net: Cents;
  retenciones: Cents;
  /** Modelo 130 payments per quarter (estimated or filed). */
  paid130: Cents[];
  /** Modelo 303 results per quarter (positive = paid). */
  results303: Cents[];
  ivaCharged: Cents;
  ivaDeducted: Cents;
  invoiceCount: number;
};

export function yearSummary(data: BudgetData, s: TaxSettings, year: number, today: Date): YearSummary {
  const regime = s.ivaRegime ?? 'general';
  let income = 0;
  let expenses = 0;
  for (let m = 1; m <= 12; m++) {
    const rec = data.months[`${year}-${String(m).padStart(2, '0')}`];
    if (!rec) continue;
    if (s.incomeFrom !== 'invoices') income += rec.incomes.filter((i) => i.name === s.autonomoIncome).reduce((t, i) => t + i.amount, 0);
    expenses += [...rec.expenses, ...rec.oneOffs].reduce((t, e) => t + irpfExpense(e, regime), 0);
  }
  const inv = invoiceIncome(data, `${year}-01-01`, `${year}-12-31`);
  if (s.incomeFrom === 'invoices') income += inv.base;
  const paid130: Cents[] = [];
  const results303: Cents[] = [];
  let ivaCharged = 0;
  let ivaDeducted = 0;
  for (let q = 1 as Quarter; q <= 4; q = (q + 1) as Quarter) {
    const filed = q < 4 ? s.filed[q as 1 | 2 | 3] : undefined;
    paid130.push(filed ? Math.max(0, filed.box19) : s.autonomoIncome || s.incomeFrom === 'invoices' ? trackQuarter(data, s, year, q, today).result.toPay : 0);
    const r = computeModelo303(data, year, q, s.ivaCarryIn ?? 0);
    results303.push(r.result);
    ivaCharged += r.devengado;
    ivaDeducted += r.deducible;
  }
  return {
    year,
    income,
    expenses,
    net: income - expenses,
    retenciones: retencionesUpTo(data, s, year, `${year}-12`),
    paid130,
    results303,
    ivaCharged,
    ivaDeducted,
    invoiceCount: inv.count,
  };
}
