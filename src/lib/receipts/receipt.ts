/**
 * Reading a receipt photo with Claude. Shared by the app and the scanning server
 * (/server/receipt-scanner), so both send exactly the same request. No React Native imports.
 */
import type { Cents } from '../money';
import { ScanError, ScanFile, ScanMessage, extractionRequest, messageJson, toCents } from '../scan/common';

export type ScannedReceipt = {
  shop: string;
  /** "YYYY-MM-DD", or undefined if the receipt has no readable date. */
  date?: string;
  total: Cents;
  /** Each line as printed, after quantity; discounts are negative. */
  lines: ReceiptLine[];
  /** Fields the reader isn't sure about, to point out on the review screen. */
  unsure?: ReceiptField[];
};

/** A product line. `qty` (when more than 1) and `kg` (sold by weight) are kept when the receipt prints them. */
export type ReceiptLine = { name: string; amount: Cents; qty?: number; kg?: number; unsure?: boolean };

export type ReceiptField = 'shop' | 'date' | 'total' | 'lines';

const SYSTEM = `You read photos of shop receipts, mostly Spanish supermarket tickets (Mercadona, Lidl, Carrefour, Dia, Aldi, Consum, Eroski and others), and return their contents as JSON.

Rules:
- shop: the store or brand name as a person would say it, e.g. "Mercadona", not the company's legal name or address.
- date: the purchase date as YYYY-MM-DD. Spanish receipts print day first (28/11/2026). Use "" if there is no readable date.
- total_cents: the final amount paid (TOTAL, TOTAL A PAGAR, IMPORTE), in euro cents as an integer. 12,34 € is 1234.
- items: one entry per product line, in the order printed, with the line's final price in cents (unit price times quantity, as printed in the line's amount column). Write names in readable sentence case, keep them short, and keep the language of the receipt.
- Discounts, coupons and deposit refunds are their own items with a negative amount_cents.
- Leave out tax (IVA) breakdowns, subtotals, payment method, card details, change given, loyalty points and anything else that is not something bought.
- If the photo is not a receipt, or is too blurry to read, set is_receipt to false and leave the other fields empty or 0.
- Never guess a number you cannot read. Leave it out rather than invent it.`;

/** JSON schema the model must follow (structured outputs). */
export const RECEIPT_SCHEMA = {
  type: 'object',
  properties: {
    is_receipt: { type: 'boolean' },
    shop: { type: 'string' },
    date: { type: 'string' },
    total_cents: { type: 'integer' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, amount_cents: { type: 'integer' } },
        required: ['name', 'amount_cents'],
        additionalProperties: false,
      },
    },
  },
  required: ['is_receipt', 'shop', 'date', 'total_cents', 'items'],
  additionalProperties: false,
} as const;

/** The Messages API request for one receipt photo. */
export const receiptRequest = (file: ScanFile) => extractionRequest(file, SYSTEM, RECEIPT_SCHEMA, 'Read this receipt.');

/** Pull the receipt out of a Messages API response. Throws ScanError with a message fit for the user. */
export const receiptFromMessage = (message: ScanMessage): ScannedReceipt => receiptFromJson(messageJson(message));

/** Validate the model's JSON and turn it into app data. */
export function parseReceiptJson(text: string): ScannedReceipt {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ScanError("The receipt couldn't be read. Try a sharper photo.", 'unreadable');
  }
  return receiptFromJson(raw);
}

function receiptFromJson(raw: unknown): ScannedReceipt {
  const r = raw as Record<string, unknown>;
  if (!r || typeof r !== 'object') throw new ScanError("The receipt couldn't be read.", 'unreadable');
  if (r.is_receipt === false) throw new ScanError("That doesn't look like a receipt. Try again with the whole receipt in view.", 'not-a-match');

  const cents = toCents;
  const lines = (Array.isArray(r.items) ? r.items : [])
    .map((i) => ({ name: String((i as Record<string, unknown>)?.name ?? '').trim(), amount: cents((i as Record<string, unknown>)?.amount_cents) }))
    .filter((l) => l.name && l.amount !== 0);
  const total = cents(r.total_cents) || linesTotal(lines);
  if (total <= 0 && lines.length === 0) throw new ScanError("No prices could be read. Try a sharper photo.", 'unreadable');

  const date = typeof r.date === 'string' && validDate(r.date) ? r.date : undefined;
  return { shop: typeof r.shop === 'string' ? r.shop.trim() : '', date, total, lines };
}

export const linesTotal = (lines: { amount: Cents }[]): Cents => lines.reduce((t, l) => t + l.amount, 0);

function validDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  return y >= 2000 && date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d;
}
