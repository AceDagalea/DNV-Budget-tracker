/**
 * Issuing, voiding and correcting invoices made in the app, with their Veri*factu records.
 *
 * Issuing is switched off outside development builds until the app can send records to the AEAT
 * and the publisher has signed the declaración responsable (RD 1007/2023 art. 13). Logged invoices
 * (issued with another tool) are always available: they create no records.
 */
import type { BudgetData } from '../budget';
import { invoiceTotals } from './calc';
import { defaultSeries, formatInvoiceNumber, nextNumber } from './numbering';
import type { Invoice } from './types';
import { invoiceProblems, profileProblems } from './validate';
import { BillingRecord, lastRecord, recordAmount, recordDate, recordHash, timestampWithOffset } from './verifactu';

/** Issuing is only offered in development builds, and there it can be turned off in Settings. */
export function issuingAvailable(prefs: { invoiceIssuing?: boolean }, dev: boolean = __DEV__): boolean {
  return dev && prefs.invoiceIssuing !== false;
}

export const invoicesOf = (d: BudgetData): Invoice[] => d.invoices ?? [];
export const billingLogOf = (d: BudgetData): BillingRecord[] => d.billingLog ?? [];

let seq = 0;
const recId = (now: Date) => `rec-${now.getTime().toString(36)}-${(seq = (seq + 1) % 1e6).toString(36)}`;

export type IssueResult = { ok: true; data: BudgetData; invoice: Invoice } | { ok: false; problems: string[] };

export function issueInvoice(data: BudgetData, invoiceId: string, now: Date, offsetMinutes?: number): IssueResult {
  const all = invoicesOf(data);
  const inv = all.find((i) => i.id === invoiceId);
  if (!inv) return { ok: false, problems: ['Invoice not found.'] };
  if (inv.status !== 'draft' || inv.origin !== 'issued') return { ok: false, problems: ['Only drafts can be issued.'] };
  const problems = [...profileProblems(data.business), ...invoiceProblems(inv, all)];
  if (problems.length) return { ok: false, problems };
  const business = data.business!;

  const number = nextNumber(all, inv.series);
  const fullNumber = formatInvoiceNumber(inv.series, number);
  const t = invoiceTotals(inv);
  const log = billingLogOf(data);
  const issuerTaxId = business.taxId.toUpperCase().replace(/[\s.-]/g, '');
  const prev = lastRecord(log, issuerTaxId);
  const record: BillingRecord = {
    id: recId(now),
    kind: 'alta',
    invoiceId: inv.id,
    issuerTaxId,
    invoiceNumber: fullNumber,
    issueDate: recordDate(inv.issueDate),
    type: inv.type,
    cuotaTotal: recordAmount(t.iva),
    importeTotal: recordAmount(t.total),
    previousHash: prev?.hash ?? '',
    generatedAt: timestampWithOffset(now, offsetMinutes),
    hash: '',
    submission: 'pending',
  };
  record.hash = recordHash(record);
  const { tradeName: _t, phone: _p, iban: _i, professional: _pr, activityStart: _a, defaultRetencionPct: _d, defaultIvaRate: _r, paymentDays: _pd, footer: _f, ...issuer } = business;
  const issued: Invoice = {
    ...inv,
    status: 'issued',
    number,
    fullNumber,
    issuer,
    recordHash: record.hash,
    updatedAt: now.toISOString(),
  };
  return {
    ok: true,
    invoice: issued,
    data: { ...data, invoices: all.map((i) => (i.id === inv.id ? issued : i)), billingLog: [...log, record] },
  };
}

/**
 * Void an invoice that should never have been issued (anulación record). An invoice that was
 * really sent but is wrong is corrected with a rectifying invoice instead.
 */
export function cancelInvoice(data: BudgetData, invoiceId: string, now: Date, offsetMinutes?: number): BudgetData {
  const all = invoicesOf(data);
  const inv = all.find((i) => i.id === invoiceId);
  if (!inv || inv.status !== 'issued') return data;
  if (inv.origin === 'logged') {
    return { ...data, invoices: all.map((i) => (i.id === invoiceId ? { ...i, status: 'cancelled', updatedAt: now.toISOString() } : i)) };
  }
  const log = billingLogOf(data);
  const issuerTaxId = inv.issuer!.taxId.toUpperCase().replace(/[\s.-]/g, '');
  const prev = lastRecord(log, issuerTaxId);
  const record: BillingRecord = {
    id: recId(now),
    kind: 'anulacion',
    invoiceId: inv.id,
    issuerTaxId,
    invoiceNumber: inv.fullNumber!,
    issueDate: recordDate(inv.issueDate),
    previousHash: prev?.hash ?? '',
    generatedAt: timestampWithOffset(now, offsetMinutes),
    hash: '',
    submission: 'pending',
  };
  record.hash = recordHash(record);
  return {
    ...data,
    invoices: all.map((i) => (i.id === invoiceId ? { ...i, status: 'cancelled', updatedAt: now.toISOString() } : i)),
    billingLog: [...log, record],
  };
}

/**
 * A draft rectifying invoice that reverses `invoiceId` in full (rectificación por diferencias:
 * the same lines with negative quantities). Edit it to keep only the part being corrected.
 */
export function draftRectification(
  original: Invoice,
  ids: { invoice: string; line: () => string },
  today: string,
  reason = '',
): Invoice {
  const now = new Date().toISOString();
  return {
    id: ids.invoice,
    origin: 'issued',
    status: 'draft',
    type: 'R1',
    series: defaultSeries(Number(today.slice(0, 4)), true),
    issueDate: today,
    client: { ...original.client },
    clientId: original.clientId,
    lines: original.lines.map((l) => ({ ...l, id: ids.line(), quantity: -l.quantity })),
    treatment: original.treatment,
    treatmentNote: original.treatmentNote,
    retencionPct: original.retencionPct,
    rectifies: { invoiceId: original.id, fullNumber: original.fullNumber ?? '', issueDate: original.issueDate, reason },
    createdAt: now,
    updatedAt: now,
  };
}
