/**
 * Reading a receipt from the lines the phone's on-device text recognition (Google ML Kit) finds
 * in a photo. Free and offline, but rougher than AI reading: the review screen always lets the
 * person fix the shop, total and lines before saving. No React Native imports, so it's testable.
 */
import type { Cents } from '../money';
import { ScanError } from '../scan/common';
import type { ScannedReceipt } from './receipt';

export type Box = { left: number; top: number; right: number; bottom: number };
export type OcrLine = { text: string; frame?: Box };

/** A price at the end of a row: 1,23 or 1.23, maybe negative, maybe with € or a tax letter after. */
const TRAILING_PRICE = /(?:^|\s)([-−]?\d{1,4}(?:[.,]\d{3})*[.,]\d{2})\s*(?:€|eur|e)?\s*(?:[a-c]\b|\*)?\s*$/i;
const DATE = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/;
const TOTAL = /\b(total(?!\s*(?:art|uds|unid|items|productos))|importe\s+total|a\s+pagar|total\s+a\s+pagar)\b/i;
/** Rows that hold a price but aren't something bought. */
const NOT_AN_ITEM =
  /\b(sub\s?total|total|iva|i\.v\.a|base\s+imp|imponible|cuota|tarjeta|visa|mastercard|efectivo|entregado|cambio|devoluci[oó]n|a\s+pagar|importe|pago|n\.?i\.?f|c\.?i\.?f|tel[eé]fono|tlf|factura|ahorro\s+total|puntos|saldo)\b/i;
const DISCOUNT = /\b(dto|descuento|desc\.?|promo|promoci[oó]n|cup[oó]n|oferta|ahorro|rebaja)\b/i;
/** A row that's only a weight or unit price ("0,550 kg x 2,15 €/kg"), which belongs to the name above it. */
const WEIGHT_ROW = /^\s*[\d.,]+\s*(kg|g|l|ud|uds|u)\b|€\s*\/\s*(kg|l|ud)|\b\d+\s*x\s*[\d.,]+/i;

const KNOWN_SHOPS = [
  'Mercadona', 'Lidl', 'Carrefour', 'Dia', 'Aldi', 'Consum', 'Eroski', 'Alcampo', 'Hipercor', 'El Corte Inglés',
  'Ahorramas', 'Bonpreu', 'Caprabo', 'Condis', 'Simply', 'Spar', 'Gadis', 'Froiz', 'BM', 'Covirán', 'Masymas', 'Mas',
];

const centsOf = (s: string): Cents => {
  const neg = /^[-−]/.test(s);
  const digits = s.replace(/[-−]/, '');
  // The last separator is the decimal point; any before it group thousands.
  const [, whole, frac] = /^(.*)[.,](\d{2})$/.exec(digits) ?? [];
  const c = Number(whole.replace(/[.,]/g, '')) * 100 + Number(frac);
  return neg ? -c : c;
};

const sentence = (s: string) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t ? t[0].toUpperCase() + t.slice(1).toLowerCase() : t;
};

/**
 * Put text that sits on the same printed row together. ML Kit often reads a receipt's name
 * column and price column as separate blocks, so rows are rebuilt from where the text sits.
 */
export function rowsOf(lines: OcrLine[]): string[] {
  const framed = lines.filter((l) => l.frame && l.text.trim());
  if (framed.length < lines.filter((l) => l.text.trim()).length) return lines.map((l) => l.text.trim()).filter(Boolean);
  const sorted = [...framed].sort((a, b) => a.frame!.top - b.frame!.top);
  const rows: { mid: number; height: number; parts: OcrLine[] }[] = [];
  for (const l of sorted) {
    const f = l.frame!;
    const mid = (f.top + f.bottom) / 2;
    const height = Math.max(1, f.bottom - f.top);
    const row = rows.find((r) => Math.abs(r.mid - mid) < Math.min(r.height, height) * 0.5);
    if (row) row.parts.push(l);
    else rows.push({ mid, height, parts: [l] });
  }
  return rows
    .sort((a, b) => a.mid - b.mid)
    .map((r) => r.parts.sort((a, b) => a.frame!.left - b.frame!.left).map((p) => p.text.trim()).join(' '));
}

function shopOf(rows: string[]): string {
  const head = rows.slice(0, 8).join(' ');
  for (const s of KNOWN_SHOPS) if (new RegExp(`\\b${s}\\b`, 'i').test(head)) return s;
  // Otherwise the first row near the top that is mostly letters.
  const first = rows.slice(0, 5).find((r) => (r.match(/[a-záéíóúñ]/gi)?.length ?? 0) >= 3 && !NOT_AN_ITEM.test(r) && !/\d{5}/.test(r));
  return first ? sentence(first.replace(/\b(s\.?a\.?|s\.?l\.?u?\.?)\s*$/i, '')) : '';
}

function dateOf(rows: string[]): string | undefined {
  for (const r of rows) {
    const m = DATE.exec(r);
    if (!m) continue;
    const day = Number(m[1]);
    const month = Number(m[2]);
    const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    if (day < 1 || day > 31 || month < 1 || month > 12 || year < 2000 || year > 2099) continue;
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  return undefined;
}

/** Read a receipt from recognised text lines. Throws ScanError when it isn't a receipt. */
export function receiptFromLines(lines: OcrLine[]): ScannedReceipt {
  const rows = rowsOf(lines);
  if (!rows.length) throw new ScanError("No text could be read in the photo. Try again in better light, with the whole receipt flat in the frame.", 'unreadable');

  // The total: the first row that says TOTAL and ends in a price (later "total" rows are often
  // tax summaries or card slips).
  let totalAt = -1;
  let total: Cents = 0;
  for (let i = 0; i < rows.length; i++) {
    if (!TOTAL.test(rows[i]) || /sub\s?total|iva|ahorro/i.test(rows[i])) continue;
    const m = TRAILING_PRICE.exec(rows[i]) ?? TRAILING_PRICE.exec(rows[i + 1] ?? '');
    if (m) {
      totalAt = i;
      total = centsOf(m[1]);
      break;
    }
  }

  const items: { name: string; amount: Cents }[] = [];
  const end = totalAt >= 0 ? totalAt : rows.length;
  let pendingName = '';
  for (let i = 0; i < end; i++) {
    const row = rows[i];
    const m = TRAILING_PRICE.exec(row);
    if (!m) {
      // A product name whose price is on the weight row below it.
      pendingName = (row.match(/[a-záéíóúñ]/gi)?.length ?? 0) >= 3 && !NOT_AN_ITEM.test(row) ? row : '';
      continue;
    }
    if (NOT_AN_ITEM.test(row)) {
      pendingName = '';
      continue;
    }
    let amount = centsOf(m[1]);
    let name = row.slice(0, m.index).trim();
    if (WEIGHT_ROW.test(name) || !/[a-záéíóúñ]{2}/i.test(name)) {
      if (!pendingName) continue;
      name = pendingName;
    }
    pendingName = '';
    // Drop a quantity in front and a unit price left in the middle ("2 LECHE 1,05 2,10").
    name = name
      .replace(/^\d{1,3}\s*(x\s*)?(?=[a-záéíóúñ])/i, '')
      .replace(/\s[-−]?\d{1,4}[.,]\d{2}\s*(€|eur)?\s*$/i, '')
      .trim();
    if (DISCOUNT.test(name) && amount > 0) amount = -amount;
    items.push({ name: sentence(name), amount });
  }

  if (!items.length && !total)
    throw new ScanError("This doesn't look like a receipt. Try again with the whole receipt in the photo.", 'not-a-match');
  return { shop: shopOf(rows), date: dateOf(rows), total: total || items.reduce((t, l) => t + l.amount, 0), lines: items };
}
