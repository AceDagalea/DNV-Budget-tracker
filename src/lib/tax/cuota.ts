/**
 * Cuota de autónomo (RETA) bracket check for 2026.
 *
 * Since 2023 the monthly contribution depends on real net income (Real Decreto-ley 13/2022). You
 * pick a bracket (tramo) during the year; after the Renta, the Seguridad Social compares it with
 * your real income and charges the difference or refunds it (regularización).
 *
 * - Brackets and bases: Orden PJC/297/2026, cotización 2026 (BOE-A-2026-7296), tabla reducida
 *   (3 tramos) and tabla general (12 tramos).
 * - Rates 2026 on the chosen base: contingencias comunes 28.30%, profesionales 1.30%, cese de
 *   actividad 0.90%, formación profesional 0.10%, MEI 0.90% = 31.50%.
 * - Income counted (AEAT, "Información para determinar el rendimiento neto"): IRPF net activity
 *   income (casilla 0224) plus the RETA contributions paid (casilla 0186); then a 7% deduction for
 *   generic expenses (art. 308.1.c LGSS; 3% for company directors), divided over 12 months.
 */
import type { Cents } from '../money';

export type Tramo = { table: 'reducida' | 'general'; n: number; /** Monthly net income range, cents. */ from: Cents; to: Cents | null; baseMin: Cents; baseMax: Cents };

const e = (euros: number) => Math.round(euros * 100);

export const TRAMOS_2026: Tramo[] = [
  { table: 'reducida', n: 1, from: 0, to: e(670), baseMin: e(653.59), baseMax: e(718.94) },
  { table: 'reducida', n: 2, from: e(670.01), to: e(900), baseMin: e(718.95), baseMax: e(900) },
  { table: 'reducida', n: 3, from: e(900.01), to: e(1166.69), baseMin: e(849.67), baseMax: e(1166.7) },
  { table: 'general', n: 1, from: e(1166.7), to: e(1300), baseMin: e(950.98), baseMax: e(1300) },
  { table: 'general', n: 2, from: e(1300.01), to: e(1500), baseMin: e(960.78), baseMax: e(1500) },
  { table: 'general', n: 3, from: e(1500.01), to: e(1700), baseMin: e(960.78), baseMax: e(1700) },
  { table: 'general', n: 4, from: e(1700.01), to: e(1850), baseMin: e(1143.79), baseMax: e(1850) },
  { table: 'general', n: 5, from: e(1850.01), to: e(2030), baseMin: e(1209.15), baseMax: e(2030) },
  { table: 'general', n: 6, from: e(2030.01), to: e(2330), baseMin: e(1274.51), baseMax: e(2330) },
  { table: 'general', n: 7, from: e(2330.01), to: e(2760), baseMin: e(1356.21), baseMax: e(2760) },
  { table: 'general', n: 8, from: e(2760.01), to: e(3190), baseMin: e(1437.91), baseMax: e(3190) },
  { table: 'general', n: 9, from: e(3190.01), to: e(3620), baseMin: e(1519.61), baseMax: e(3620) },
  { table: 'general', n: 10, from: e(3620.01), to: e(4050), baseMin: e(1601.31), baseMax: e(4050) },
  { table: 'general', n: 11, from: e(4050.01), to: e(6000), baseMin: e(1732.03), baseMax: e(5101.2) },
  { table: 'general', n: 12, from: e(6000.01), to: null, baseMin: e(1928.1), baseMax: e(5101.2) },
];

/** Total RETA rate for 2026, in basis points (31.50%). */
export const RETA_RATE_BP_2026 = 3150;

export const cuotaFor = (base: Cents) => Math.round((base * RETA_RATE_BP_2026) / 10000);

export function tramoFor(monthlyNet: Cents): Tramo {
  return TRAMOS_2026.find((t) => monthlyNet <= (t.to ?? Infinity)) ?? TRAMOS_2026[TRAMOS_2026.length - 1];
}

export type CuotaCheck = {
  /** Year's activity income and expenses, projected from the months so far. */
  projectedIncome: Cents;
  projectedExpenses: Cents;
  /** Monthly net income as the Seguridad Social counts it. */
  monthlyNet: Cents;
  tramo: Tramo;
  cuotaMin: Cents;
  cuotaMax: Cents;
  /** Current monthly cuota compared with the bracket's minimum: positive = paying less than the minimum. */
  shortfallPerMonth?: Cents;
  /** Rough year-end regularización: positive = you'd likely pay more, negative = refund. */
  regularizacion?: Cents;
};

/**
 * Project the year from `monthsCounted` months of income and expenses, work out the monthly net
 * income the Seguridad Social uses, and the bracket it lands in.
 * `expensesYtd` excludes the cuota itself; `cuotaPaid` is the monthly cuota being paid now.
 * Hard-to-justify allowance (simplificada, 2026): 10% capped at €3,000 (Real Decreto-ley 43/2026).
 */
export function checkCuota(args: {
  incomeYtd: Cents;
  expensesYtd: Cents;
  monthsCounted: number;
  simplified: boolean;
  cuotaPaid?: Cents;
  /** Director of a company (societario): 3% generic deduction instead of 7%. */
  societario?: boolean;
}): CuotaCheck {
  const months = Math.max(1, Math.min(12, args.monthsCounted));
  const income = Math.round((args.incomeYtd * 12) / months);
  const expenses = Math.round((args.expensesYtd * 12) / months);
  const cuotaYear = (args.cuotaPaid ?? 0) * 12;
  // IRPF net income (0224) is after the cuota; adding the cuota back (0186) leaves income − other expenses − allowance.
  const beforeAllowance = income - expenses - cuotaYear;
  const allowance = args.simplified && beforeAllowance > 0 ? Math.min(Math.round(beforeAllowance * 0.1), 300000) : 0;
  const computable = income - expenses - allowance;
  const generic = args.societario ? 3 : 7;
  const monthlyNet = Math.max(0, Math.round((computable * (100 - generic)) / 100 / 12));
  const tramo = tramoFor(monthlyNet);
  const cuotaMin = cuotaFor(tramo.baseMin);
  const cuotaMax = cuotaFor(tramo.baseMax);
  const out: CuotaCheck = { projectedIncome: income, projectedExpenses: expenses, monthlyNet, tramo, cuotaMin, cuotaMax };
  if (args.cuotaPaid !== undefined) {
    out.shortfallPerMonth = cuotaMin - args.cuotaPaid;
    // Over the year: below the bracket minimum → pay the difference; above its maximum → refund.
    out.regularizacion =
      args.cuotaPaid < cuotaMin ? (cuotaMin - args.cuotaPaid) * 12 : args.cuotaPaid > cuotaMax ? (cuotaMax - args.cuotaPaid) * 12 : 0;
  }
  return out;
}
