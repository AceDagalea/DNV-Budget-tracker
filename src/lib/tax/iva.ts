/**
 * IVA on expenses and income, shared by Modelo 130 (income tax) and Modelo 303 (IVA).
 *
 * An IVA-registered autónomo (régimen general) gets back the IVA on business expenses through
 * Modelo 303, so for income tax only the base counts as an expense. When the activity is exempt
 * (art. 20 LIVA, e.g. health or teaching) that IVA can't be deducted and the full amount paid is the
 * expense.
 */
import type { BudgetData, LineItem } from '../budget';
import { invoiceTotals } from '../invoices/calc';
import type { Invoice } from '../invoices/types';
import type { Cents } from '../money';

/**
 * - general: files Modelo 303.
 * - exempt: only IVA-exempt work (art. 20 LIVA), no 303; IVA paid on costs is part of the expense.
 * - recargo: retailer under recargo de equivalencia, no 303 for that activity; for income tax the IVA
 *   charged is part of income and the IVA + recargo paid is part of the expense.
 * - igicIpsi: Canarias (IGIC, Modelo 420) or Ceuta/Melilla (IPSI). No Modelo 303; IGIC on costs is
 *   recovered through IGIC, so like 'general' only the base counts for income tax.
 * - simplificado: IVA módulos; not offered in the app.
 */
export type IvaRegime = 'general' | 'exempt' | 'recargo' | 'simplificado' | 'igicIpsi';

/** Regimes where the indirect tax on costs is recovered, so only the base is an income-tax expense. */
export const recoversInputTax = (regime: IvaRegime) => regime === 'general' || regime === 'igicIpsi';

/** Split an amount that includes IVA at `rate` into base and IVA. */
export function splitIva(amount: Cents, rate: number | undefined): { base: Cents; iva: Cents } {
  if (!rate) return { base: amount, iva: 0 };
  const base = Math.round((amount * 100) / (100 + rate));
  return { base, iva: amount - base };
}

/** The business share of an expense that counts for income tax (Modelo 130). */
export function irpfExpense(item: LineItem, regime: IvaRegime): Cents {
  if (!item.deductiblePercent) return 0;
  const counted = recoversInputTax(regime) ? splitIva(item.amount, item.ivaRate).base : item.amount;
  return Math.round((counted * item.deductiblePercent) / 100);
}

/**
 * The IVA on an expense that can be deducted on Modelo 303: the business share of it.
 * Art. 95 LIVA allows deduction only for goods and services used for the activity; for a car or
 * other item used partly privately, the business share is the presumption (50% for cars, art. 95.Tres.2ª).
 */
export function deductibleIva(item: LineItem): { base: Cents; iva: Cents } {
  if (!item.deductiblePercent || !item.ivaRate) return { base: 0, iva: 0 };
  const { base, iva } = splitIva(item.amount, item.ivaRate);
  return {
    base: Math.round((base * item.deductiblePercent) / 100),
    iva: Math.round((iva * item.deductiblePercent) / 100),
  };
}

/** Invoices that count for tax: issued or logged, not drafts and not voided. */
export const countedInvoices = (d: BudgetData): Invoice[] => (d.invoices ?? []).filter((i) => i.status === 'issued');

/** Date an invoice counts on: the operation date when given (devengo), otherwise the issue date. */
export const taxDate = (i: Invoice) => i.operationDate || i.issueDate;

/** Invoice base and retención between two dates (inclusive, "YYYY-MM-DD"). */
export function invoiceIncome(d: BudgetData, from: string, to: string): { base: Cents; retencion: Cents; count: number } {
  let base = 0;
  let retencion = 0;
  let count = 0;
  for (const i of countedInvoices(d)) {
    const day = taxDate(i);
    if (day < from || day > to) continue;
    const t = invoiceTotals(i);
    base += t.base;
    retencion += t.retencion;
    count++;
  }
  return { base, retencion, count };
}
