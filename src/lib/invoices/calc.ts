/**
 * Invoice totals. Bases are worked out per line, IVA per rate (one rounding per rate, as the
 * invoice shows one tax amount per rate: RD 1619/2012 art. 6.1.f and 6.2), retención on the total base.
 */
import type { Cents } from '../money';
import type { Invoice, InvoiceLine, IvaRate, IvaTreatment } from './types';

export const chargesIva = (t: IvaTreatment) => t === 'standard';

/** Line amount before IVA, rounded half away from zero to the cent. */
export function lineBase(line: Pick<InvoiceLine, 'quantity' | 'unitPrice' | 'discountPct'>): Cents {
  const gross = line.quantity * line.unitPrice * (1 - (line.discountPct ?? 0) / 100);
  return Math.sign(gross) * Math.round(Math.abs(gross));
}

export type RateBreakdown = { rate: IvaRate; base: Cents; iva: Cents };

export type InvoiceTotals = {
  /** One row per IVA rate used (a single 0% row when no IVA is charged). */
  byRate: RateBreakdown[];
  base: Cents;
  iva: Cents;
  retencion: Cents;
  /** Base + IVA: the invoice amount, before the retención the client withholds. */
  total: Cents;
  /** What the client pays: total − retención. */
  toPay: Cents;
};

const roundCents = (x: number): Cents => Math.sign(x) * Math.round(Math.abs(x));

export function invoiceTotals(inv: Pick<Invoice, 'lines' | 'treatment' | 'retencionPct'>): InvoiceTotals {
  const groups = new Map<IvaRate, Cents>();
  const iva = chargesIva(inv.treatment);
  for (const l of inv.lines) {
    const rate: IvaRate = iva ? l.ivaRate : 0;
    groups.set(rate, (groups.get(rate) ?? 0) + lineBase(l));
  }
  const byRate = [...groups.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([rate, base]) => ({ rate, base, iva: roundCents((base * rate) / 100) }));
  const base = byRate.reduce((t, r) => t + r.base, 0);
  const ivaTotal = byRate.reduce((t, r) => t + r.iva, 0);
  const retencion = roundCents((base * (inv.retencionPct || 0)) / 100);
  const total = base + ivaTotal;
  return { byRate, base, iva: ivaTotal, retencion, total, toPay: total - retencion };
}

/** Legal mention printed on the invoice when it carries no IVA (RD 1619/2012 art. 6.1.j). */
export const TREATMENT_NOTE: Record<Exclude<IvaTreatment, 'standard'>, string> = {
  exempt: 'Operación exenta de IVA (artículo 20 de la Ley 37/1992)',
  euServices: 'Inversión del sujeto pasivo. Operación no sujeta al IVA español (artículo 69.Uno.1º de la Ley 37/1992)',
  nonEuServices: 'Operación no sujeta al IVA español por reglas de localización (artículo 69 de la Ley 37/1992)',
  reverseCharge: 'Inversión del sujeto pasivo (artículo 84.Uno.2º de la Ley 37/1992)',
  euGoods: 'Entrega intracomunitaria exenta (artículo 25 de la Ley 37/1992)',
  exportGoods: 'Exportación exenta (artículo 21 de la Ley 37/1992)',
};

export const treatmentNote = (inv: Pick<Invoice, 'treatment' | 'treatmentNote'>) =>
  inv.treatment === 'standard' ? undefined : inv.treatmentNote?.trim() || TREATMENT_NOTE[inv.treatment];

/**
 * Suggested retención: only professionals invoicing a business or professional in Spain withhold
 * (art. 101.5 LIRPF, art. 95 RIRPF). 7% the year the activity starts and the next two, 15% after.
 */
export function suggestedRetencion(
  profile: { professional: boolean; activityStart?: string; defaultRetencionPct?: number },
  client: { isBusiness: boolean; country: string },
  issueDate: string,
): number {
  if (!profile.professional || !client.isBusiness || client.country.toUpperCase() !== 'ES') return 0;
  if (profile.activityStart) {
    const startYear = Number(profile.activityStart.slice(0, 4));
    if (Number(issueDate.slice(0, 4)) <= startYear + 2) return 7;
  }
  return profile.defaultRetencionPct ?? 15;
}

/** Suggested IVA treatment from where the client is and whether it's a business. */
export function suggestedTreatment(client: { isBusiness: boolean; country: string }, goods = false): IvaTreatment {
  const country = client.country.toUpperCase();
  if (country === 'ES') return 'standard';
  const eu = ['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK'].includes(country);
  if (goods) return eu ? (client.isBusiness ? 'euGoods' : 'standard') : 'exportGoods';
  // Services to private people in the EU are generally taxed in Spain (art. 69.Uno.2º), save special rules.
  if (eu) return client.isBusiness ? 'euServices' : 'standard';
  return 'nonEuServices';
}
