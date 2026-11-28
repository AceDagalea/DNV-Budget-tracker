/**
 * Reading a receipt photo with Claude. This file is shared by the app (maker test mode) and the
 * scanning server in /server/receipt-scanner, so both send exactly the same request.
 * Keep it free of React Native imports.
 */
import type Anthropic from '@anthropic-ai/sdk';

import type { Cents } from '../money';

export const RECEIPT_MODEL = 'claude-opus-5-5';

export type ScannedReceipt = {
  shop: string;
  /** "YYYY-MM-DD", or undefined if the receipt has no readable date. */
  date?: string;
  total: Cents;
  /** Each line as printed, after quantity; discounts are negative. */
  lines: { name: string; amount: Cents }[];
};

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

export type ReceiptImage = { base64: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' };

/** The Messages API request for one receipt photo. */
export function receiptRequest(image: ReceiptImage): Anthropic.Beta.MessageCreateParamsNonStreaming {
  return {
    model: RECEIPT_MODEL,
    max_tokens: 16000,
    // Reading a receipt is a simple extraction, so low effort keeps the cost per scan down.
    output_config: { effort: 'low', format: { type: 'json_schema', schema: RECEIPT_SCHEMA } },
    // If a request is ever declined by a safety check, the API retries it on another model.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.base64 } },
          { type: 'text', text: 'Read this receipt.' },
        ],
      },
    ],
  };
}

export class ReceiptError extends Error {
  constructor(
    message: string,
    readonly kind: 'not-a-receipt' | 'unreadable' | 'auth' | 'network' | 'limit' | 'server',
  ) {
    super(message);
  }
}

/** Pull the receipt out of a Messages API response. Throws ReceiptError with a message fit for the user. */
export function receiptFromMessage(message: Pick<Anthropic.Beta.BetaMessage, 'content' | 'stop_reason'>): ScannedReceipt {
  if (message.stop_reason === 'refusal') throw new ReceiptError("This photo couldn't be read. Try another one.", 'unreadable');
  if (message.stop_reason === 'max_tokens') throw new ReceiptError('This receipt is too long to read in one go.', 'unreadable');
  const text = message.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  return parseReceiptJson(text);
}

/** Validate the model's JSON and turn it into app data. */
export function parseReceiptJson(text: string): ScannedReceipt {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ReceiptError("The receipt couldn't be read. Try a sharper photo.", 'unreadable');
  }
  const r = raw as Record<string, unknown>;
  if (!r || typeof r !== 'object') throw new ReceiptError("The receipt couldn't be read.", 'unreadable');
  if (r.is_receipt === false) throw new ReceiptError("That doesn't look like a receipt. Try again with the whole receipt in view.", 'not-a-receipt');

  const cents = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0);
  const lines = (Array.isArray(r.items) ? r.items : [])
    .map((i) => ({ name: String((i as Record<string, unknown>)?.name ?? '').trim(), amount: cents((i as Record<string, unknown>)?.amount_cents) }))
    .filter((l) => l.name && l.amount !== 0);
  const total = cents(r.total_cents) || linesTotal(lines);
  if (total <= 0 && lines.length === 0) throw new ReceiptError("No prices could be read. Try a sharper photo.", 'unreadable');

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
