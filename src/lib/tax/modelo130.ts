/**
 * Modelo 130 (IRPF pago fraccionado, estimación directa, non-agricultural activity) for tax year 2026.
 *
 * Sources (checked 28 Nov 2026):
 * - AEAT instructions for Modelo 130, section I (page updated 11 Sep 2026): box rules 01–19,
 *   20% rate, 8% for Ceuta/Melilla and La Palma (Q3–Q4 2026), box 13 minoración, box 15 and 16 limits.
 * - AEAT news on Real Decreto-ley 43/2026 (25 Nov 2026): for 2026 the hard-to-justify expenses
 *   allowance in estimación directa simplificada rises from 5% to 10%, capped at €3,000, and is
 *   applied in the Q4 2026 pago fraccionado.
 *
 * All amounts are in cents and cumulative from 1 January to the end of the period.
 * Every result is an estimate, not a filed return.
 */
import type { Cents } from '../money';

export const SUPPORTED_YEAR = 2026;

export type Quarter = 1 | 2 | 3 | 4;

/** What was actually filed for an earlier quarter of the same year. */
export type FiledQuarter = {
  /**
   * Boxes 01, 02 and 06 are cumulative from 1 January. When they're known (for example from an
   * imported form), they replace the app's own month-by-month totals up to that quarter.
   */
  box01?: Cents;
  box02?: Cents;
  box06?: Cents;
  box07: Cents;
  box15: Cents;
  box16: Cents;
  box19: Cents;
};

export type Modelo130Input = {
  year: number;
  quarter: Quarter;
  /** Box 01: income from 1 Jan, excluding IVA. */
  income: Cents;
  /** Deductible expenses from 1 Jan, excluding IVA (before the hard-to-justify allowance). */
  expenses: Cents;
  /** Box 06: retenciones e ingresos a cuenta on activity income from 1 Jan. */
  retenciones: Cents;
  /** Estimación directa simplificada (gets the hard-to-justify allowance) or normal. */
  simplified: boolean;
  /** Opted for the art. 32.2 LIRPF / art. 26 RIRPF reduction: then no hard-to-justify allowance. */
  art26Reduction: boolean;
  /**
   * Last year's net activity income, for box 13. No activity last year counts as 0 (AEAT box 13
   * instructions: "se considerará que la cuantía de los rendimientos netos del ejercicio anterior son
   * cero"), so it gets the full €100. null = not known: no reduction is applied (errs towards paying more).
   */
  prevYearNetIncome: Cents | null;
  /** Entitled to the 8% rate (Ceuta, Melilla, or La Palma for Q3–Q4 2026). */
  reducedRate: boolean;
  /** Earlier quarters of the same year, oldest first (length must be quarter - 1). */
  previous: FiledQuarter[];
  /** Box 18, only for a complementaria. */
  previouslyPaid?: Cents;
};

export type Modelo130Result = {
  allowance: Cents;
  allowanceRule: string;
  rate: number;
  box01: Cents;
  box02: Cents;
  box03: Cents;
  box04: Cents;
  box05: Cents;
  box06: Cents;
  box07: Cents;
  box12: Cents;
  box13: Cents;
  box14: Cents;
  box15: Cents;
  box16: Cents;
  box17: Cents;
  box18: Cents;
  box19: Cents;
  /** Amount to pay (0 if box 19 is negative). */
  toPay: Cents;
  /** Negative box 19 in Q1–Q3 that can be deducted later this year. Q4 negatives go to the annual Renta. */
  toDeductLater: Cents;
};

/** Round half up (away from zero for positives) to whole cents. */
const round = (x: number): Cents => Math.sign(x) * Math.round(Math.abs(x));

export function minoracion(prevYearNetIncome: Cents | null): Cents {
  if (prevYearNetIncome === null) return 0; // unknown: leave it out rather than guess
  if (prevYearNetIncome <= 900000) return 10000;
  if (prevYearNetIncome <= 1000000) return 7500;
  if (prevYearNetIncome <= 1100000) return 5000;
  if (prevYearNetIncome <= 1200000) return 2500;
  return 0;
}

export function computeModelo130(input: Modelo130Input): Modelo130Result {
  if (input.year !== SUPPORTED_YEAR) throw new Error(`Only tax year ${SUPPORTED_YEAR} is supported`);
  if (input.previous.length !== input.quarter - 1) throw new Error('previous must list every earlier quarter');

  const base = input.income - input.expenses;
  let allowance = 0;
  let allowanceRule = 'No hard-to-justify allowance (estimación directa normal)';
  if (input.simplified && input.art26Reduction) {
    allowanceRule = 'No hard-to-justify allowance (art. 26 reduction chosen)';
  } else if (input.simplified) {
    const [pct, cap] = input.quarter === 4 ? [0.1, 300000] : [0.05, 200000];
    allowance = base > 0 ? Math.min(round(base * pct), cap) : 0;
    allowanceRule =
      input.quarter === 4
        ? 'Hard-to-justify allowance 10%, max €3,000 (RDL 43/2026, Q4 2026)'
        : 'Hard-to-justify allowance 5%, max €2,000';
  }

  const rate = input.reducedRate ? 0.08 : 0.2;
  const box01 = input.income;
  const box02 = input.expenses + allowance;
  const box03 = box01 - box02;
  const box04 = box03 > 0 ? round(box03 * rate) : 0;
  const box05 =
    input.previous.reduce((t, q) => t + Math.max(q.box07, 0), 0) - input.previous.reduce((t, q) => t + q.box16, 0);
  const box06 = input.retenciones;
  const box07 = box04 - box05 - box06;
  const box12 = Math.max(box07, 0); // box 11 (agricultural) is always 0 here
  const box13 = minoracion(input.prevYearNetIncome);
  const box14 = box12 - box13;

  const negatives = input.previous.reduce((t, q) => t + (q.box19 < 0 ? -q.box19 : 0), 0);
  const alreadyUsed = input.previous.reduce((t, q) => t + q.box15, 0);
  const unused = Math.max(negatives - alreadyUsed, 0);
  const box15 = box14 > 0 ? Math.min(unused, box14) : 0;
  const box16 = 0; // home deduction (DT 18ª) is not supported
  const box17 = box14 - box15 - box16;
  const box18 = input.previouslyPaid ?? 0;
  const box19 = box17 - box18;

  return {
    allowance,
    allowanceRule,
    rate,
    box01,
    box02,
    box03,
    box04,
    box05,
    box06,
    box07,
    box12,
    box13,
    box14,
    box15,
    box16,
    box17,
    box18,
    box19,
    toPay: Math.max(box19, 0),
    toDeductLater: box19 < 0 && input.quarter < 4 ? -box19 : 0,
  };
}

/** Filing window for a quarter's Modelo 130. */
export function filingWindow(year: number, quarter: Quarter): string {
  switch (quarter) {
    case 1:
      return `1–20 April ${year}`;
    case 2:
      return `1–20 July ${year}`;
    case 3:
      return `1–20 October ${year}`;
    case 4:
      return `1–30 January ${year + 1}`;
  }
}
