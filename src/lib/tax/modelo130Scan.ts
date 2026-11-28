/**
 * Reading a filed Modelo 130 (PDF from the AEAT, or a photo of it) with Claude, so someone who
 * starts using the app mid-year can bring in the quarters they already filed instead of
 * backdating months of expenses. Shared by the app and the scanning server: no React Native imports.
 */
import type { Cents } from '../money';
import { ScanError, ScanFile, ScanMessage, extractionRequest, messageJson, toCents } from '../scan/common';
import type { FiledQuarter, Quarter } from './modelo130';

/** Boxes of the non-agricultural Modelo 130 that the app reads. 08 to 11 are agricultural. */
export const MODELO130_BOXES = ['01', '02', '03', '04', '05', '06', '07', '12', '13', '14', '15', '16', '17', '18', '19'] as const;
export type BoxId = (typeof MODELO130_BOXES)[number];

export const BOX_LABELS: Record<BoxId, string> = {
  '01': 'Income from 1 January',
  '02': 'Expenses from 1 January',
  '03': 'Net profit (01 − 02)',
  '04': '20% of box 03',
  '05': 'Paid in earlier quarters',
  '06': 'Retenciones',
  '07': 'Subtotal (04 − 05 − 06)',
  '12': 'Total (07 + 11, if positive)',
  '13': 'Low-income reduction',
  '14': 'Difference (12 − 13)',
  '15': 'Earlier negative results',
  '16': 'Home loan deduction',
  '17': 'Subtotal (14 − 15 − 16)',
  '18': 'Paid before (complementaria)',
  '19': 'Result',
};

export type ScannedModelo130 = {
  /** 0 if not readable. */
  year: number;
  /** null if not readable. */
  quarter: Quarter | null;
  complementaria: boolean;
  boxes: Record<BoxId, Cents>;
};

const SYSTEM = `You read Spanish Modelo 130 forms (IRPF, pago fraccionado for autónomos in estimación directa) from a PDF or a photo, and return the box figures as JSON.

Rules:
- year: the ejercicio, e.g. 2026. quarter: the periodo, 1T = 1, 2T = 2, 3T = 3, 4T = 4. Use 0 for either if you can't read it.
- complementaria: true only if the form is marked as a declaración complementaria.
- For each box (casilla) 01, 02, 03, 04, 05, 06, 07, 12, 13, 14, 15, 16, 17, 18 and 19 of section I (actividades económicas en estimación directa, excluding agrarian ones), give the amount in euro cents as an integer: 1.234,56 is 123456. Negative amounts stay negative. An empty box is 0.
- Ignore section II (actividades agrícolas, boxes 08 to 11) and anything that is not a box amount.
- Never return names, NIF/DNI, addresses, bank account numbers or any other personal data.
- If the file is not a Modelo 130, set is_modelo130 to false and every number to 0.
- Never guess a number you cannot read; use 0.`;

const boxProps = Object.fromEntries(MODELO130_BOXES.map((b) => [`box${b}`, { type: 'integer' }]));

export const MODELO130_SCHEMA = {
  type: 'object',
  properties: {
    is_modelo130: { type: 'boolean' },
    year: { type: 'integer' },
    quarter: { type: 'integer' },
    complementaria: { type: 'boolean' },
    ...boxProps,
  },
  required: ['is_modelo130', 'year', 'quarter', 'complementaria', ...MODELO130_BOXES.map((b) => `box${b}`)],
  additionalProperties: false,
};

export const modelo130Request = (file: ScanFile) =>
  extractionRequest(file, SYSTEM, MODELO130_SCHEMA, 'Read this Modelo 130.');

export const modelo130FromMessage = (message: ScanMessage): ScannedModelo130 => modelo130FromJson(messageJson(message));

export function modelo130FromJson(raw: unknown): ScannedModelo130 {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (r.is_modelo130 === false)
    throw new ScanError("That doesn't look like a Modelo 130. Try the PDF from the AEAT, or a photo of the whole first page.", 'not-a-match');
  const boxes = Object.fromEntries(MODELO130_BOXES.map((b) => [b, toCents(r[`box${b}`])])) as Record<BoxId, Cents>;
  if (MODELO130_BOXES.every((b) => boxes[b] === 0))
    throw new ScanError('No box amounts could be read. Try the PDF, or a sharper photo.', 'unreadable');
  const q = toCents(r.quarter);
  const y = toCents(r.year);
  return {
    year: y >= 2000 && y <= 2100 ? y : 0,
    quarter: q >= 1 && q <= 4 ? (q as Quarter) : null,
    complementaria: r.complementaria === true,
    boxes,
  };
}

/**
 * Arithmetic checks between boxes, to catch a misread number before it's saved.
 * Each problem names the box that doesn't add up.
 */
export function checkBoxes(b: Record<BoxId, Cents>): string[] {
  const out: string[] = [];
  const eq = (box: BoxId, expected: Cents, rule: string) => {
    if (Math.abs(b[box] - expected) > 1) out.push(`Box ${box} should be ${rule}.`);
  };
  eq('03', b['01'] - b['02'], '01 − 02');
  eq('07', b['04'] - b['05'] - b['06'], '04 − 05 − 06');
  eq('12', Math.max(b['07'], 0), 'box 07 if positive, else 0');
  eq('14', b['12'] - b['13'], '12 − 13');
  eq('17', b['14'] - b['15'] - b['16'], '14 − 15 − 16');
  eq('19', b['17'] - b['18'], '17 − 18');
  return out;
}

/** What the app keeps from a filed form. */
export const filedFromBoxes = (b: Record<BoxId, Cents>): FiledQuarter => ({
  box01: b['01'],
  box02: b['02'],
  box06: b['06'],
  box07: b['07'],
  box15: b['15'],
  box16: b['16'],
  box19: b['19'],
});

/** A made-up Q2 2026 form, for practice mode. */
export const SAMPLE_MODELO130: ScannedModelo130 = {
  year: 2026,
  quarter: 2,
  complementaria: false,
  boxes: {
    '01': 1800000,
    '02': 375000,
    '03': 1425000,
    '04': 285000,
    '05': 130000,
    '06': 0,
    '07': 155000,
    '12': 155000,
    '13': 0,
    '14': 155000,
    '15': 0,
    '16': 0,
    '17': 155000,
    '18': 0,
    '19': 155000,
  },
};
