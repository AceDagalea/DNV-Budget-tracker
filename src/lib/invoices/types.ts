/**
 * Invoices (facturas) and the people they go to.
 *
 * Sync-friendly shape: every list is an array of objects with a stable string `id`, kept as a
 * top-level key of BudgetData (`invoices`, `clients`, `billingLog`), and the business profile is
 * one plain object (`business`).
 *
 * Legal references:
 * - Real Decreto 1619/2012 (Reglamento de facturación), art. 6 (full invoice content), art. 7
 *   (simplified invoices), art. 15 (rectifying invoices).
 * - Ley 37/1992 del IVA: art. 20 (exemptions), art. 25 (intra-EU supplies of goods), art. 69 and
 *   70 (place of supply of services), art. 84.Uno.2º (domestic reverse charge), art. 90-91 (rates).
 * - Real Decreto 1007/2023 and Orden HAC/1177/2024 (Veri*factu billing records), see ./verifactu.
 */
import type { Cents } from '../money';

/** Spanish IVA rates in force for 2026 (art. 90 and 91 LIVA). */
export const IVA_RATES = [21, 10, 4, 0] as const;
export type IvaRate = (typeof IVA_RATES)[number];

/**
 * How IVA applies to the whole invoice. Anything other than 'standard' charges no IVA and needs a
 * legal mention on the invoice (RD 1619/2012 art. 6.1.j).
 */
export type IvaTreatment =
  | 'standard'
  /** Exempt under art. 20 LIVA (e.g. health care, education). */
  | 'exempt'
  /** Services to a business in another EU country: not subject in Spain (art. 69.Uno.1º LIVA), reverse charge there. */
  | 'euServices'
  /** Services to a client outside the EU: not subject in Spain (art. 69 LIVA). */
  | 'nonEuServices'
  /** Domestic reverse charge (art. 84.Uno.2º LIVA), e.g. some construction work. */
  | 'reverseCharge'
  /** Goods sent to a business in another EU country: exempt (art. 25 LIVA). */
  | 'euGoods'
  /** Goods exported outside the EU: exempt (art. 21 LIVA). */
  | 'exportGoods';

export type Party = {
  name: string;
  /** NIF/NIE/CIF for Spain, VAT number for EU, tax id elsewhere. */
  taxId: string;
  address?: string;
  postcode?: string;
  city?: string;
  province?: string;
  /** ISO 3166-1 alpha-2, "ES" for Spain. */
  country: string;
  email?: string;
};

export type Client = Party & {
  id: string;
  /** Business or professional (true) or a private person (false). Retención and full invoices depend on it. */
  isBusiness: boolean;
  notes?: string;
  updatedAt: string;
};

export type InvoiceLine = {
  id: string;
  description: string;
  /** Up to 3 decimals, e.g. 1.5 hours. Negative only on rectifying invoices. */
  quantity: number;
  /** Price per unit before IVA. */
  unitPrice: Cents;
  /** 0–100. */
  discountPct?: number;
  ivaRate: IvaRate;
};

/**
 * F1 full invoice, F2 simplified (art. 7 RD 1619/2012, up to €400 IVA included),
 * R1 rectifying for errors or art. 80.1, 80.2 and 80.6 LIVA, R4 rectifying for any other reason.
 * Codes as used in Veri*factu records.
 */
export type InvoiceType = 'F1' | 'F2' | 'R1' | 'R4';

export type InvoiceStatus = 'draft' | 'issued' | 'cancelled';

export type Invoice = {
  id: string;
  /** 'logged': issued with another tool, recorded here for tax. 'issued': created and issued in this app. */
  origin: 'logged' | 'issued';
  status: InvoiceStatus;
  type: InvoiceType;
  /** Series, e.g. "F2026". Rectifying invoices use their own series (RD 1619/2012 art. 6.1.a). */
  series: string;
  /** Number within the series, given when the invoice is issued. Logged invoices keep their own full number in `fullNumber`. */
  number?: number;
  /** The full invoice number as printed, e.g. "F2026-0007". */
  fullNumber?: string;
  /** Fecha de expedición, "YYYY-MM-DD". */
  issueDate: string;
  /** Date of the supply if different from the issue date. */
  operationDate?: string;
  dueDate?: string;
  /** Day the client paid, "YYYY-MM-DD". */
  paidDate?: string;
  clientId?: string;
  /** Client details as they were when the invoice was issued. */
  client: Party & { isBusiness: boolean };
  /** Issuer details as they were when the invoice was issued (issued invoices only). */
  issuer?: Party;
  lines: InvoiceLine[];
  treatment: IvaTreatment;
  /** Legal mention printed when no IVA is charged. Filled from the treatment if empty. */
  treatmentNote?: string;
  /** IRPF retención, percent: 15 general, 7 for new professionals (art. 101.5 LIRPF), 0 for none. */
  retencionPct: number;
  notes?: string;
  /** For R1/R4: the invoice this corrects. */
  rectifies?: { invoiceId?: string; fullNumber: string; issueDate: string; reason: string };
  /** Hash of the billing record that registered this invoice (issued invoices). */
  recordHash?: string;
  createdAt: string;
  updatedAt: string;
};

/** The person or business issuing invoices: the autónomo. */
export type BusinessProfile = Party & {
  /** Trading name shown above the legal name, optional. */
  tradeName?: string;
  phone?: string;
  /** Shown on invoices for bank transfer. */
  iban?: string;
  /** Professional activity (sección 2ª IAE): its invoices to businesses carry retención. */
  professional: boolean;
  /** Day the activity started, "YYYY-MM-DD": the reduced 7% retención applies that year and the next two. */
  activityStart?: string;
  defaultRetencionPct?: number;
  defaultIvaRate?: IvaRate;
  /** Payment terms in days, for the due date. */
  paymentDays?: number;
  footer?: string;
};
