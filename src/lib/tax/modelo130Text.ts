/**
 * Finding Modelo 130 box amounts in plain text: the text layer of the Tax Agency's PDF, or the
 * lines a phone's on-device text recognition reads from a photo. Free, and works offline.
 */
import { parseSignedAmount } from '../money';
import { ScanError } from '../scan/common';
import { BoxId, MODELO130_BOXES, ScannedModelo130, checkBoxes } from './modelo130Scan';
import type { Quarter } from './modelo130';

const BOX_SET = new Set<string>(MODELO130_BOXES);
/** Spanish amounts as the form prints them: 1.234,56 or 0,00, maybe negative or with €. */
const AMOUNT = /^[-−]?\d{1,3}(\.\d{3})*,\d{2}€?$|^[-−]?\d+,\d{2}€?$/;

const amountOf = (t: string) => parseSignedAmount(t.replace(/[€−]/g, (c) => (c === '−' ? '-' : '')));

export type FoundModelo130 = ScannedModelo130 & {
  /** Boxes that were actually found; the rest are 0. */
  found: BoxId[];
  /** Arithmetic problems between the boxes found. */
  problems: string[];
};

/**
 * Read the boxes from lines of text. On each line, a box number (01, 02 … 19) followed by an
 * amount gives that box. Form field values, when the PDF has them, are used for boxes not found.
 */
export function modelo130FromLines(lines: string[], fields: { name: string; value: string }[] = []): FoundModelo130 {
  const boxes = Object.fromEntries(MODELO130_BOXES.map((b) => [b, 0])) as Record<BoxId, number>;
  const found = new Set<BoxId>();

  for (const line of lines) {
    const tokens = line.split(/\s+/).filter(Boolean);
    for (let i = 0; i < tokens.length; i++) {
      const id = tokens[i].replace(/[^\d]/g, '').length === 2 && /^\[?\d{2}\]?$/.test(tokens[i]) ? tokens[i].replace(/\D/g, '') : '';
      if (!BOX_SET.has(id) || found.has(id as BoxId)) continue;
      for (let j = i + 1; j < Math.min(tokens.length, i + 4); j++) {
        if (/^\[?\d{2}\]?$/.test(tokens[j]) && BOX_SET.has(tokens[j].replace(/\D/g, ''))) break;
        if (AMOUNT.test(tokens[j])) {
          const v = amountOf(tokens[j]);
          if (v !== null) {
            boxes[id as BoxId] = v;
            found.add(id as BoxId);
          }
          break;
        }
      }
    }
  }

  for (const f of fields) {
    const m = /(?:casilla|cas|c|box)?[_\s-]?(\d{2})\s*$/i.exec(f.name);
    const id = m?.[1];
    if (!id || !BOX_SET.has(id) || found.has(id as BoxId)) continue;
    const v = amountOf(f.value.trim());
    if (v !== null) {
      boxes[id as BoxId] = v;
      found.add(id as BoxId);
    }
  }

  const all = lines.join('\n');
  const yearMatch = /ejercicio\D{0,40}(20\d{2})/i.exec(all) ?? /\b(202\d|203\d)\b/.exec(all);
  const quarterMatch = /per[ií]odo\D{0,40}([1-4])\s?T\b/i.exec(all) ?? /\b([1-4])T\b/.exec(all);
  return {
    year: yearMatch ? Number(yearMatch[1]) : 0,
    quarter: quarterMatch ? (Number(quarterMatch[1]) as Quarter) : null,
    complementaria: /complementaria\D{0,20}(x|s[ií])\b/i.test(all),
    boxes,
    found: MODELO130_BOXES.filter((b) => found.has(b)),
    problems: checkBoxes(boxes),
  };
}

/** Like modelo130FromLines, but fails with a clear message when too little was found. */
export function requireModelo130(
  lines: string[],
  fields: { name: string; value: string }[] = [],
  from: 'pdf' | 'photo' = 'pdf',
): FoundModelo130 {
  if (!lines.join('').trim() && !fields.length)
    throw new ScanError(
      from === 'pdf'
        ? "This PDF has no text in it (it's probably a scan), so it can't be read for free. Use the PDF you downloaded from the Tax Agency, or turn on AI reading."
        : 'No text could be read in the photo. Try again in good light with the whole page flat in the frame, or use the PDF.',
      'unreadable',
    );
  const r = modelo130FromLines(lines, fields);
  if (r.found.length < 5)
    throw new ScanError(
      "The boxes couldn't be found in this file. Check it's a Modelo 130, or type the boxes in by hand on the Tax tab.",
      'not-a-match',
    );
  return r;
}
