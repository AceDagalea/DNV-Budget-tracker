/**
 * What an invoice must contain before it can be issued (RD 1619/2012 art. 6 and 7).
 * Returns problems as short English sentences; the screens translate them.
 */
import { invoiceTotals } from './calc';
import { isValidSpanishTaxId } from './nif';
import { latestIssueDate } from './numbering';
import type { BusinessProfile, Invoice } from './types';

/** Simplified invoices: up to €400 IVA included (art. 4.1 RD 1619/2012). */
export const SIMPLIFIED_LIMIT_CENTS = 40000;

export function profileProblems(p: BusinessProfile | undefined): string[] {
  if (!p) return ['Add your business details (name, NIF and address) in Settings first.'];
  const out: string[] = [];
  if (!p.name.trim()) out.push('Your name or business name is missing.');
  if (!p.taxId.trim()) out.push('Your NIF is missing.');
  else if (!isValidSpanishTaxId(p.taxId)) out.push('Your NIF doesn’t look right. Check the letter.');
  if (!p.address?.trim() || !p.postcode?.trim() || !p.city?.trim()) out.push('Your address is incomplete (street, postcode and town).');
  return out;
}

export function invoiceProblems(inv: Invoice, all: Invoice[]): string[] {
  const out: string[] = [];
  const isRect = inv.type === 'R1' || inv.type === 'R4';
  if (!inv.lines.length) out.push('Add at least one line.');
  inv.lines.forEach((l, i) => {
    if (!l.description.trim()) out.push(`Line ${i + 1} needs a description.`);
    if (!Number.isFinite(l.quantity) || l.quantity === 0) out.push(`Line ${i + 1} needs a quantity.`);
    if (!isRect && (l.quantity < 0 || l.unitPrice < 0)) out.push(`Line ${i + 1} can’t be negative. Use a rectifying invoice to correct an amount.`);
  });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inv.issueDate)) out.push('Pick the issue date.');
  const latest = latestIssueDate(
    all.filter((x) => x.id !== inv.id),
    inv.series,
  );
  if (latest && inv.issueDate < latest) out.push(`The date can’t be before the last invoice in series ${inv.series} (${latest}).`);

  const t = invoiceTotals(inv);
  if (inv.type === 'F2') {
    if (t.total > SIMPLIFIED_LIMIT_CENTS) out.push('A simplified invoice can be at most €400 including IVA. Make a full invoice.');
  } else {
    if (!inv.client.name.trim()) out.push('Add the client’s name.');
    // Full invoices carry the client's tax id when they are a business, and always for
    // exempt intra-EU supplies and reverse charge (art. 6.1.d).
    const needsId = inv.client.isBusiness || inv.treatment !== 'standard';
    if (needsId && !inv.client.taxId.trim()) out.push('Add the client’s NIF or VAT number.');
    if (inv.client.country.toUpperCase() === 'ES' && inv.client.taxId.trim() && !isValidSpanishTaxId(inv.client.taxId))
      out.push('The client’s NIF doesn’t look right. Check the letter.');
    if (inv.client.isBusiness && !inv.client.address?.trim()) out.push('Add the client’s address.');
  }
  if (isRect) {
    if (!inv.rectifies?.fullNumber.trim()) out.push('Say which invoice this corrects.');
    if (!inv.rectifies?.reason.trim()) out.push('Say why the invoice is being corrected.');
  }
  if (inv.retencionPct < 0 || inv.retencionPct > 50) out.push('The retención percentage looks wrong.');
  return out;
}
