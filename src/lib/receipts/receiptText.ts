/**
 * Reading a receipt from the lines the phone's on-device text recognition (Google ML Kit) finds
 * in a photo. Free and offline. Receipts have no fixed template, so this works from what every
 * Spanish till slip has in common: a header with the shop, product rows ending in a price, a
 * TOTAL, then payment and IVA details. It also says how sure it is, so the review screen can
 * point at the fields worth checking. No React Native imports, so it's testable.
 */
import type { Cents } from '../money';
import { ScanError } from '../scan/common';
import type { ReceiptField, ScannedReceipt } from './receipt';

export type Box = { left: number; top: number; right: number; bottom: number };
/** A line of text ML Kit found, with its box and, when given, the boxes of its words. */
export type OcrLine = { text: string; frame?: Box; elements?: { text: string; frame: Box }[] };

// ── Patterns ────────────────────────────────────────────────────────────────

/** A price: 1,23 / 1.23 / 1.234,56, maybe negative. */
const PRICE = String.raw`[-−]?\d{1,4}(?:[.,]\d{3})*[.,]\d{2}`;
/** A price at the end of a row, maybe followed by €, EUR, a tax letter (A, B, C…) or a star. */
const TRAILING_PRICE = new RegExp(String.raw`(?:^|[\s:])(${PRICE})(?:\s*(?:€|eur|e))?(?:\s*[a-e]|\s*\*)?\s*$`, 'i');
const DATE = /\b(\d{1,2})\s?[/.-]\s?(\d{1,2})\s?[/.-]\s?(\d{4}|\d{2})\b/;

/** Words that mark the amount paid, strongest first. */
const TOTAL_WORDS: [RegExp, number][] = [
  [/\btotal\s+a\s+pagar\b/i, 5],
  [/\bimporte\s+total\b/i, 5],
  [/\btotal\s*\(?\s*(€|eur)\s*\)?/i, 5],
  [/\btotal\s+compra\b/i, 5],
  [/\btotal\s+venta\b/i, 5],
  [/\ba\s+pagar\b/i, 4],
  [/\btotal\b/i, 3],
  [/\bimporte\b/i, 1],
];
/** "Total" rows that aren't the amount paid. */
const NOT_THE_TOTAL = /sub\s?-?total|total\s+(ahorro|ahorrado|descuentos?|iva|cuota|base|art[ií]culos|arts?|uds|unid|items|productos|puntos|l[ií]neas)|ahorro\s+total|base\s+imp|iva|cuota|neto/i;
/** Payment rows: the amount there should equal the total. */
const PAYMENT = /\b(tarjeta|visa|mastercard|maestro|d[eé]bito|cr[eé]dito|contactless|bizum|efectivo|pago\s+con|importe\s+pagado|entregado|cobrado)\b/i;
/** Rows with a price that aren't something bought. */
const NOT_AN_ITEM = new RegExp(
  [
    String.raw`\bsub\s?-?total\b`, String.raw`\btotal\b`, String.raw`\bi\.?v\.?a\.?\b`, String.raw`\bbase\s+imp`, String.raw`\bimponible\b`,
    String.raw`\bcuota\b`, PAYMENT.source, String.raw`\bcambio\b`, String.raw`\bdevoluci[oó]n\b`, String.raw`\ba\s+pagar\b`,
    String.raw`\bn\.?i\.?f\b`, String.raw`\bc\.?i\.?f\b`, String.raw`\btel[eé]fono\b`, String.raw`\btlf\b`, String.raw`\bfactura\b`,
    String.raw`\bpuntos\b`, String.raw`\bsaldo\b`, String.raw`\bacumulado\b`, String.raw`\bahorro\s+(total|acumulado)\b`,
    String.raw`\btotal\s+ahorro\b`, String.raw`\bredondeo\b`, String.raw`\bn[ºo°]\s*art`, String.raw`\bart[ií]culos\b`,
  ].join('|'),
  'i',
);
/** A row of the IVA table: "10% 5,00 0,50" or "B 10,00% 4,55 0,45". */
const TAX_TABLE_ROW = /^\s*(?:[a-e]\s+)?\d{1,2}(?:[.,]\d{1,2})?\s?%/i;
const DISCOUNT = /\b(dto\.?|descuento|desc\.?|promo|promoci[oó]n|cup[oó]n|oferta|ahorro|rebaja|2\s?[ªa]\s?ud|lidl\s+plus|club\s+dia|bonificaci[oó]n|vale)\b/i;
/** A row that's only quantity × unit price or a weight, belonging to the product next to it. */
const DETAIL_ROW =
  /^\s*(?:\d+(?:[.,]\d+)?\s*(?:kg|g|gr|l|ud|uds|u)\b|\d+\s*[x×]\s*\d+[.,]\d{2}\b|\d+[.,]\d{3}\s*(?:kg)?\s*[x×]?|[x×]\s*\d)|(?:€|eur)\s*\/\s*(?:kg|l|ud)/i;
/** Column headings, separator lines and other noise inside the item list. */
const NOISE = /^(?:descripci[oó]n|art[ií]culo|cant\.?|uds|p\.?\s?unit|precio|importe|eur|€|[-=_*.\s]+)(?:\s+(?:descripci[oó]n|art[ií]culo|cant\.?|uds|p\.?\s?unit|precio|importe|eur|€))*\s*$/i;

const KNOWN_SHOPS: [RegExp, string][] = [
  [/mercadona/i, 'Mercadona'],
  [/\blidl\b/i, 'Lidl'],
  [/carrefour/i, 'Carrefour'],
  [/\bdia\b(?!\s*\d)|dia\s+retail|supermercados\s+dia/i, 'Dia'],
  [/\baldi\b/i, 'Aldi'],
  [/alcampo|auchan/i, 'Alcampo'],
  [/\bconsum\b/i, 'Consum'],
  [/eroski/i, 'Eroski'],
  [/hipercor/i, 'Hipercor'],
  [/el\s+corte\s+ingl[eé]s/i, 'El Corte Inglés'],
  [/ahorram[aá]s/i, 'Ahorramás'],
  [/bon\s?preu|esclat/i, 'Bonpreu'],
  [/caprabo/i, 'Caprabo'],
  [/condis/i, 'Condis'],
  [/\bspar\b/i, 'Spar'],
  [/\bgadis\b/i, 'Gadis'],
  [/\bfroiz\b/i, 'Froiz'],
  [/\bbm\s+supermercados|\bbm\b/i, 'BM'],
  [/covir[aá]n/i, 'Covirán'],
  [/mas\s?y\s?mas|masymas/i, 'Masymas'],
  [/supercor/i, 'Supercor'],
  [/\bsimply\b/i, 'Simply'],
  [/hiperdino/i, 'HiperDino'],
  [/\bfamilia\b/i, 'Familia'],
  [/\bprimaprix\b/i, 'Primaprix'],
  [/\bcostco\b/i, 'Costco'],
  [/\bmakro\b/i, 'Makro'],
  [/\bikea\b/i, 'IKEA'],
  [/\bdecathlon\b/i, 'Decathlon'],
  [/\bprimark\b/i, 'Primark'],
  [/\bleroy\s+merlin\b/i, 'Leroy Merlin'],
  [/\bfarmacia\b/i, 'Farmacia'],
  [/\brepsol\b/i, 'Repsol'],
  [/\bcepsa\b|\bmoeve\b/i, 'Cepsa'],
];

// ── Small helpers ───────────────────────────────────────────────────────────

const letters = (s: string) => s.match(/[a-záéíóúüñç]/gi)?.length ?? 0;

/** Fix the usual OCR slips inside numbers: O for 0, l or I for 1, spaces around the comma. */
export function cleanOcr(text: string): string {
  return (
    text
      .replace(/(^|[\s\d-])([\dOo])\s*([.,])\s+(\d{2})\b/g, '$1$2$3$4')
      .replace(/(^|[\s\d-])([\dOo])\s+([.,])(\d{2})\b/g, '$1$2$3$4')
      .split(/\s+/)
      // Inside a number-like word, O is 0 and l, I or | is 1.
      .map((w) => (/\d/.test(w) && /^[-−]?[\dOoIl|]+(?:[.,][\dOoIl|]+)*(?:€)?$/.test(w) ? w.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1') : w))
      .join(' ')
      .replace(/(\d[.,]\d{2})€/g, '$1 €')
      .trim()
  );
}

const centsOf = (s: string): Cents => {
  const neg = /^[-−]/.test(s);
  const [, whole, frac] = /^(.*)[.,](\d{2})$/.exec(s.replace(/[-−]/, '')) ?? ['', '0', '0'];
  const c = Number(whole.replace(/[.,]/g, '')) * 100 + Number(frac);
  return neg ? -c : c;
};

const sentence = (s: string) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t ? t[0].toUpperCase() + t.slice(1).toLowerCase() : t;
};

// ── Rows ────────────────────────────────────────────────────────────────────

/**
 * Put text that sits on the same printed row together, left to right. ML Kit often reads a
 * receipt's name and price columns as separate blocks, and photos are rarely straight, so rows
 * are rebuilt from where each piece sits, allowing for a tilt measured from the photo itself.
 */
export function rowsOf(lines: OcrLine[]): string[] {
  const present = lines.filter((l) => l.text.trim());
  if (present.some((l) => !l.frame)) return present.map((l) => cleanOcr(l.text));

  const slope = estimateSlope(present);
  const items = present.map((l) => {
    const f = l.frame!;
    // A tilted line's box is taller than its text; its middle is still the line's middle.
    const height = Math.max(1, f.bottom - f.top - Math.abs(slope) * (f.right - f.left));
    return { text: cleanOcr(l.text), left: f.left, right: f.right, mid: (f.top + f.bottom) / 2 - slope * ((f.right - f.left) / 2), height };
  });
  // Rows are matched on where each piece would sit if the photo were straight.
  const level = (it: (typeof items)[number]) => it.mid - slope * it.left;

  const sorted = [...items].sort((a, b) => level(a) - level(b));
  const rows: { y: number; height: number; parts: typeof items }[] = [];
  for (const it of sorted) {
    const y = level(it);
    let best: (typeof rows)[number] | null = null;
    for (const r of rows) {
      const d = Math.abs(r.y - y);
      if (d < Math.min(r.height, it.height) * 0.55 && (!best || d < Math.abs(best.y - y))) best = r;
    }
    // Two pieces that overlap sideways can't be on the same row.
    if (best && best.parts.some((p) => p.left < it.right - 2 && it.left < p.right - 2)) best = null;
    if (best) {
      best.parts.push(it);
      best.y = best.parts.reduce((t, p) => t + level(p), 0) / best.parts.length;
    } else rows.push({ y, height: it.height, parts: [it] });
  }
  return rows.sort((a, b) => a.y - b.y).map((r) => r.parts.sort((a, b) => a.left - b.left).map((p) => p.text).join(' '));
}

/**
 * How much the photo is tilted, as a rise per pixel across. The best clue is ML Kit's word
 * boxes: along a tilted line, each word sits a little higher or lower than the one before.
 * Without them, nearly level pairs of a left piece and a far right piece are used.
 */
function estimateSlope(lines: OcrLine[]): number {
  const median = (xs: number[]) => (xs.sort((a, b) => a - b), xs[Math.floor(xs.length / 2)]);
  const fromWords: number[] = [];
  for (const l of lines) {
    const els = l.elements ?? [];
    if (els.length < 2) continue;
    const a = els[0].frame;
    const b = els[els.length - 1].frame;
    const dx = (b.left + b.right) / 2 - (a.left + a.right) / 2;
    if (dx > 20) fromWords.push(((b.top + b.bottom) / 2 - (a.top + a.bottom) / 2) / dx);
  }
  if (fromWords.length >= 2) return median(fromWords);

  const framed = lines.map((l) => l.frame!);
  const width = Math.max(...framed.map((f) => f.right)) - Math.min(...framed.map((f) => f.left));
  if (!(width > 0)) return 0;
  const pairs: number[] = [];
  for (const a of framed)
    for (const b of framed) {
      if (b.left - a.right < width * 0.25) continue;
      const h = Math.min(a.bottom - a.top, b.bottom - b.top);
      const dy = (b.top + b.bottom) / 2 - (a.top + a.bottom) / 2;
      if (Math.abs(dy) < h * 0.5) pairs.push(dy / (b.left - a.left));
    }
  return pairs.length >= 3 ? median(pairs) : 0;
}

// ── Fields ──────────────────────────────────────────────────────────────────

function shopOf(rows: string[]): { shop: string; sure: boolean } {
  const head = rows.slice(0, 10).join(' \n ');
  for (const [re, name] of KNOWN_SHOPS) if (re.test(head)) return { shop: name, sure: true };
  // Otherwise the first row near the top that reads like a name, not an address or a number.
  const first = rows
    .slice(0, 6)
    .find(
      (r) =>
        letters(r) >= 3 &&
        !NOT_AN_ITEM.test(r) &&
        !DATE.test(r) &&
        !/\d{5}|\b(c\/|calle|avda|avenida|plaza|pza|paseo|ctra|carretera|pol[ií]gono|local|bienvenid|ticket|gracias)\b/i.test(r),
    );
  return {
    shop: first ? sentence(first.replace(/[,.]?\s*\b(s\.?\s?a\.?\s?u?\.?|s\.?\s?l\.?\s?u?\.?|s\.?\s?coop\.?)\s*$/i, '').replace(/[,.\s]+$/, '')) : '',
    sure: false,
  };
}

function dateOf(rows: string[], today: Date): { date?: string; sure: boolean } {
  for (const r of rows) {
    const m = DATE.exec(r);
    if (!m) continue;
    const day = Number(m[1]);
    const month = Number(m[2]);
    const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    if (day < 1 || day > 31 || month < 1 || month > 12 || year < 2000 || year > 2099) continue;
    const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const when = new Date(year, month - 1, day).getTime();
    // A date in the future, or more than a year back, was probably misread.
    const sure = when <= today.getTime() + 86400000 && today.getTime() - when < 400 * 86400000;
    return { date, sure };
  }
  return { sure: false };
}

type Candidate = { at: number; amount: Cents; weight: number };

function totalCandidates(rows: string[]): Candidate[] {
  const out: Candidate[] = [];
  rows.forEach((row, i) => {
    if (NOT_THE_TOTAL.test(row)) return;
    const weight = TOTAL_WORDS.find(([re]) => re.test(row))?.[1];
    if (!weight) return;
    // The amount is on the same row, or alone on the next one.
    const m = TRAILING_PRICE.exec(row) ?? (letters(rows[i + 1] ?? '') < 3 ? TRAILING_PRICE.exec(rows[i + 1] ?? '') : null);
    if (m && centsOf(m[1]) > 0) out.push({ at: i, amount: centsOf(m[1]), weight });
  });
  return out;
}

// ── Items ───────────────────────────────────────────────────────────────────

type Item = { name: string; amount: Cents; unsure: boolean; qty?: number; kg?: number };

/** How many, or how heavy, from a row like "2 PAN 1,35 2,70", "2 x 0,79 1,58" or "0,850 kg 1,99 €/kg 1,69". */
function measureOf(text: string, amount: Cents): { qty?: number; kg?: number } {
  const kg = /(\d+[.,]\d{1,3})\s*kg\b/i.exec(text);
  if (kg) {
    const w = Number(kg[1].replace(',', '.'));
    if (w > 0 && w < 50) return { kg: w };
  }
  const q = /^\s*(\d{1,2})(?:\s*[x×])?\s+/i.exec(text);
  if (!q) return {};
  const qty = Number(q[1]);
  if (qty < 2 || qty > 50) return {};
  // With a unit price on the row too, the quantity must multiply out to the amount.
  const prices = text.match(new RegExp(PRICE, 'g')) ?? [];
  if (prices.length >= 2) {
    const unit = centsOf(prices[prices.length - 2]);
    if (Math.abs(unit * qty - amount) > 1) return {};
  }
  return { qty };
}

function itemsOf(rows: string[], start: number, end: number): Item[] {
  const items: Item[] = [];
  let pendingName = '';
  for (let i = start; i < end; i++) {
    const row = rows[i];
    if (NOISE.test(row) || TAX_TABLE_ROW.test(row)) continue;
    const m = TRAILING_PRICE.exec(row);
    if (!m) {
      // A product name whose price is on the weight or quantity row below it.
      pendingName = letters(row) >= 3 && !NOT_AN_ITEM.test(row) && !DETAIL_ROW.test(row) ? row : '';
      continue;
    }
    if (NOT_AN_ITEM.test(row)) {
      pendingName = '';
      continue;
    }
    let amount = centsOf(m[1]);
    let name = row.slice(0, m.index).trim();
    let unsure = false;
    const measure = measureOf(row, amount);
    if (DETAIL_ROW.test(name) || letters(name) < 2) {
      // "0,850 kg x 1,99 €/kg 1,69" or "2 x 0,79 1,58": the price of the name above.
      if (pendingName) {
        name = pendingName;
      } else if (items.length && DETAIL_ROW.test(name)) {
        // A detail row after its product (Lidl, Carrefour): the product's row already has the price.
        const last = items[items.length - 1];
        if (last.amount !== amount) last.unsure = true;
        else Object.assign(last, measureOf(row.slice(0, m.index), amount));
        continue;
      } else {
        continue;
      }
    }
    pendingName = '';
    name = name
      // A quantity in front: "2 LECHE", "2 X LECHE", "2x LECHE".
      .replace(/^\d{1,3}(?:\s*[x×])?\s+(?=\S)/i, '')
      .replace(/^\d{1,3}\s*[x×](?=[a-záéíóúñ])/i, '')
      // A quantity and unit price left at the end: "AGUA 1,5L 6 0,32" or "PAN 1,35".
      .replace(new RegExp(String.raw`(?:\s+\d{1,3})?(?:\s+${PRICE}\s*(?:€|eur)?)+\s*$`, 'i'), '')
      .replace(/\s+[x×]\s*$/i, '')
      .replace(/[.\s]+$/, '')
      .trim();
    if (DISCOUNT.test(name) && amount > 0) amount = -amount;
    if (letters(name) < 3 || /[^\w\sáéíóúüñç%.,/()&'ªº+-]/i.test(name)) unsure = true;
    items.push({ name: sentence(name), amount, unsure, ...measure });
  }
  return items;
}

// ── Putting it together ─────────────────────────────────────────────────────

const sum = (xs: { amount: Cents }[]) => xs.reduce((t, x) => t + x.amount, 0);

/** Read a receipt from recognised text lines. Throws ScanError when it isn't a receipt. */
export function receiptFromLines(lines: OcrLine[], today: Date = new Date()): ScannedReceipt {
  const rows = rowsOf(lines);
  if (!rows.length)
    throw new ScanError('No text could be read in the photo. Try again in better light, with the whole receipt flat in the frame.', 'unreadable');

  const candidates = totalCandidates(rows);
  const payments = rows
    .map((r) => (PAYMENT.test(r) && !/\b(entregado|cambio)\b/i.test(r) ? TRAILING_PRICE.exec(r) : null))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => centsOf(m[1]));

  // Try each candidate total: the one whose items add up to it wins; otherwise the one a card
  // payment confirms; otherwise the strongest wording, nearest the top.
  let best: { cand: Candidate | null; items: Item[]; score: number } = { cand: null, items: itemsOf(rows, 0, rows.length), score: -1 };
  for (const cand of candidates) {
    const items = itemsOf(rows, 0, cand.at);
    let score = cand.weight;
    if (items.length && sum(items) === cand.amount) score += 10;
    if (payments.includes(cand.amount)) score += 4;
    if (score > best.score) best = { cand, items, score };
  }

  const { cand } = best;
  let items = best.items;
  if (!cand) {
    // No TOTAL row: stop the items at the first payment row instead.
    const payAt = rows.findIndex((r) => PAYMENT.test(r));
    if (payAt > 0) items = itemsOf(rows, 0, payAt);
  }
  if (!items.length && !cand) throw new ScanError("This doesn't look like a receipt. Try again with the whole receipt in the photo.", 'not-a-match');

  const linesSum = sum(items);
  const total = cand?.amount ?? (payments[0] || linesSum);
  const adds = items.length > 0 && linesSum === total;
  const shop = shopOf(rows);
  const date = dateOf(rows, today);

  const unsure: ReceiptField[] = [];
  if (!shop.sure) unsure.push('shop');
  if (!date.sure) unsure.push('date');
  if (!(cand && (adds || payments.includes(cand.amount)))) unsure.push('total');
  if (!adds) unsure.push('lines');

  return {
    shop: shop.shop,
    date: date.date,
    total,
    // When everything adds up, the lines are right even if a name looks odd.
    lines: items.map((l) => ({
      name: l.name,
      amount: l.amount,
      ...(l.qty ? { qty: l.qty } : {}),
      ...(l.kg ? { kg: l.kg } : {}),
      ...(l.unsure && !adds ? { unsure: true } : {}),
    })),
    unsure,
  };
}
