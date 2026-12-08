/**
 * Modelo 303 (IVA, quarterly self-assessment) estimate for the régimen general, 2026.
 *
 * Box numbers from the AEAT "Instrucciones 2026" for Modelo 303 (sede.agenciatributaria.gob.es,
 * Modelo 303, Instrucciones 2026): 150/152 (0%), 01/03 (4%), 04/06 (10%), 07/09 (21%), 14/15
 * (changes to bases and cuotas, e.g. rectifying invoices), 27 total IVA due, 28/29 IVA on current
 * domestic purchases, 45 total to deduct, 46 result, 59 intra-EU supplies, 60 exports, 120 not
 * subject by place-of-supply rules, 122 reverse charge, 64/66 result, 110/78/87 amounts carried
 * from earlier periods, 69/71 final result.
 *
 * Covered: invoices with IVA at 21/10/4/0%, no-IVA invoices in the information boxes, IVA on business
 * expenses entered with a rate, offsetting earlier negative quarters of the same year.
 * Not covered (shown as such): recargo de equivalencia, intra-EU purchases and imports, investment
 * goods regularisation, prorrata, régimen simplificado, monthly filers (SII).
 */
import type { BudgetData } from '../budget';
import { invoiceTotals } from '../invoices/calc';
import type { Cents } from '../money';
import { countedInvoices, deductibleIva, taxDate } from './iva';
import type { Quarter } from './modelo130';

export type Modelo303Result = {
  year: number;
  quarter: Quarter;
  boxes: Record<string, Cents>;
  /** IVA charged in the quarter (box 27). */
  devengado: Cents;
  /** IVA that can be deducted (box 45). */
  deducible: Cents;
  /** Box 46 (and 64, 66): IVA charged minus deductible. */
  regimeResult: Cents;
  /** Earlier negative results used this quarter (box 78) and left for later (box 87). */
  offsetUsed: Cents;
  offsetLeft: Cents;
  /** Box 71: positive = to pay. */
  result: Cents;
  toPay: Cents;
  /** Negative result: carried to the next quarter (Q1–Q3), or to claim back or carry in Q4. */
  toOffsetOrRefund: Cents;
  invoiceCount: number;
  expenseCount: number;
};

const quarterMonths = (year: number, q: Quarter) => [1, 2, 3].map((i) => `${year}-${String((q - 1) * 3 + i).padStart(2, '0')}`);

/** IVA charged and deductible in one quarter, without offsets. */
function quarterBoxes(data: BudgetData, year: number, q: Quarter) {
  const months = quarterMonths(year, q);
  const from = `${months[0]}-01`;
  const to = `${months[2]}-31`;
  const b: Record<string, Cents> = {};
  const add = (k: string, v: Cents) => (b[k] = (b[k] ?? 0) + v);
  const RATE_BOX: Record<number, [string, string]> = { 0: ['150', '152'], 4: ['01', '03'], 10: ['04', '06'], 21: ['07', '09'] };

  let invoiceCount = 0;
  for (const inv of countedInvoices(data)) {
    const day = taxDate(inv);
    if (day < from || day > to) continue;
    invoiceCount++;
    const t = invoiceTotals(inv);
    const rect = inv.type === 'R1' || inv.type === 'R4';
    switch (inv.treatment) {
      case 'standard':
        for (const r of t.byRate) {
          if (rect) {
            add('14', r.base);
            add('15', r.iva);
          } else {
            const [bb, cb] = RATE_BOX[r.rate] ?? RATE_BOX[21];
            add(bb, r.base);
            add(cb, r.iva);
          }
        }
        break;
      case 'euServices':
        // AEAT 2026 instructions: box 59 holds intra-EU supplies of goods AND services; box 120
        // expressly excludes "las prestaciones de servicios intracomunitarias, incluidas en la casilla 59".
        add('59', t.base);
        break;
      case 'nonEuServices':
        add('120', t.base);
        break;
      case 'reverseCharge':
        add('122', t.base);
        break;
      case 'euGoods':
        add('59', t.base);
        break;
      case 'exportGoods':
        add('60', t.base);
        break;
      case 'exempt':
        // Exempt without right to deduct: no 303 box; it shows on the annual Modelo 390.
        break;
    }
  }

  let expenseCount = 0;
  for (const m of months) {
    const rec = data.months[m];
    if (!rec) continue;
    for (const e of [...rec.expenses, ...rec.oneOffs]) {
      const d = deductibleIva(e);
      if (!d.iva) continue;
      expenseCount++;
      add('28', d.base);
      add('29', d.iva);
    }
  }

  const devengado = ['152', '03', '06', '09', '15'].reduce((t, k) => t + (b[k] ?? 0), 0);
  const deducible = b['29'] ?? 0;
  b['27'] = devengado;
  b['45'] = deducible;
  b['46'] = devengado - deducible;
  return { boxes: b, devengado, deducible, invoiceCount, expenseCount };
}

/**
 * Estimate for `quarter`. Negative results of earlier quarters of the year (and `carryIn` from last
 * year) are offset against positive ones, as boxes 110, 78 and 87 do.
 */
export function computeModelo303(data: BudgetData, year: number, quarter: Quarter, carryIn: Cents = 0): Modelo303Result {
  let pending = Math.max(0, carryIn);
  let last: Modelo303Result | undefined;
  for (let q = 1 as Quarter; q <= quarter; q = (q + 1) as Quarter) {
    const qb = quarterBoxes(data, year, q);
    const boxes = { ...qb.boxes };
    const r66 = boxes['46'];
    boxes['64'] = r66;
    boxes['65'] = 10000; // 100.00%, written in hundredths of a percent
    boxes['66'] = r66;
    boxes['110'] = pending;
    const used = r66 > 0 ? Math.min(pending, r66) : 0;
    boxes['78'] = used;
    boxes['87'] = pending - used;
    const result = r66 - used;
    boxes['69'] = result;
    boxes['71'] = result;
    last = {
      year,
      quarter: q,
      boxes,
      devengado: qb.devengado,
      deducible: qb.deducible,
      regimeResult: r66,
      offsetUsed: used,
      offsetLeft: pending - used,
      result,
      toPay: Math.max(0, result),
      toOffsetOrRefund: Math.max(0, -result),
      invoiceCount: qb.invoiceCount,
      expenseCount: qb.expenseCount,
    };
    pending = pending - used + Math.max(0, -result);
  }
  return last!;
}

/** Box labels for the working, in English (the screen translates them). */
export const BOX_LABEL_303: [string, string][] = [
  ['150', 'Base at 0%'],
  ['152', 'IVA at 0%'],
  ['01', 'Base at 4%'],
  ['03', 'IVA at 4%'],
  ['04', 'Base at 10%'],
  ['06', 'IVA at 10%'],
  ['07', 'Base at 21%'],
  ['09', 'IVA at 21%'],
  ['14', 'Corrected bases'],
  ['15', 'Corrected IVA'],
  ['27', 'Total IVA charged'],
  ['28', 'Base of business purchases'],
  ['29', 'IVA on business purchases'],
  ['45', 'Total IVA to deduct'],
  ['46', 'Result (27 − 45)'],
  ['59', 'Intra-EU supplies of goods and services'],
  ['60', 'Exports'],
  ['120', 'Not subject: place-of-supply rules'],
  ['122', 'Reverse charge (client pays the IVA)'],
  ['110', 'Earlier amounts to offset'],
  ['78', 'Offset used this quarter'],
  ['87', 'Left to offset later'],
  ['71', 'Result'],
];
