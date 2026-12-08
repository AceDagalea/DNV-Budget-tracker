import type { Invoice } from './types';

/** Default series: one per year, rectifying invoices in their own (RD 1619/2012 art. 6.1.a). */
export const defaultSeries = (year: number, rectifying = false) => `${rectifying ? 'R' : 'F'}${year}`;

export const formatInvoiceNumber = (series: string, n: number) => `${series}-${String(n).padStart(4, '0')}`;

/** Next correlative number in a series, from the invoices issued in this app (drafts don't take numbers). */
export function nextNumber(invoices: Invoice[], series: string): number {
  let max = 0;
  for (const i of invoices) if (i.origin === 'issued' && i.series === series && i.number && i.number > max) max = i.number;
  return max + 1;
}

/**
 * Invoices of a series must run in date order with their numbers: a new invoice can't be dated
 * before the latest one already issued in the same series.
 */
export function latestIssueDate(invoices: Invoice[], series: string): string | undefined {
  let latest: string | undefined;
  for (const i of invoices)
    if (i.origin === 'issued' && i.series === series && i.number && (!latest || i.issueDate > latest)) latest = i.issueDate;
  return latest;
}
