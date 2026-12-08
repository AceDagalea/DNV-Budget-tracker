/**
 * Turns the budget data into Modelo 130 inputs: a live estimate for a quarter, from the months entered so far.
 */
import { BudgetData, monthKey } from '../budget';
import { IvaRegime, invoiceIncome, irpfExpense } from './iva';
import type { Cents } from '../money';
import { FiledQuarter, Modelo130Result, Quarter, SUPPORTED_YEAR, computeModelo130 } from './modelo130';

export type YesNoUnsure = 'yes' | 'no' | 'unsure';

export type TaxSettings = {
  /** Name of the income that is the autónomo activity income. */
  autonomoIncome?: string;
  method: 'simplificada' | 'normal' | 'modulos';
  art26Reduction: boolean;
  /** Last year's net activity income (rendimiento neto). 'none' = no activity last year. */
  prevYear: { kind: 'amount'; amount: Cents } | { kind: 'none' } | { kind: 'unsure' };
  /** 8% rate territory: Ceuta/Melilla all year, La Palma only Q3–Q4 2026. */
  reducedRate: 'none' | 'ceutaMelilla' | 'laPalma';
  /** Retenciones on activity income so far this year (most foreign clients withhold nothing). */
  retenciones: Cents;
  /** Figures from Modelo 130 forms already filed this year. */
  filed: Partial<Record<1 | 2 | 3, FiledQuarter>>;
  agricultural: YesNoUnsure;
  /** Professional with 70%+ of last year's professional income under retención. */
  seventyPercentRule: YesNoUnsure;
  startedAfterQ1: YesNoUnsure;
  /** With startedAfterQ1 'yes': the first quarter of the year in which the activity existed. */
  startQuarter?: 2 | 3 | 4;
  /** Tax home in País Vasco or Navarra: income tax is run by the foral treasuries, not the AEAT. */
  foral?: YesNoUnsure;
  /**
   * Where Modelo 130 income comes from: the autónomo's income line in the budget, or the invoices
   * (issued or logged). With invoices, the retenciones on them fill box 06 by themselves.
   */
  incomeFrom?: 'budget' | 'invoices';
  /** IVA regime: general (files Modelo 303), exempt activity, recargo de equivalencia, or módulos. */
  ivaRegime?: IvaRegime;
  /**
   * Pays a reduced cuota de autónomo (tarifa plana, pluriactividad bonus, other bonificaciones): the
   * bracket comparison doesn't apply, because the bracket minimum isn't what is owed.
   */
  reducedCuota?: boolean;
  /** IVA to offset carried from last year (cuotas a compensar, box 110 of the first 303). */
  ivaCarryIn?: Cents;
};

export const defaultTaxSettings = (): TaxSettings => ({
  method: 'simplificada',
  art26Reduction: false,
  prevYear: { kind: 'unsure' },
  reducedRate: 'none',
  retenciones: 0,
  filed: {},
  agricultural: 'no',
  seventyPercentRule: 'no',
  startedAfterQ1: 'no',
});

export type Blocker = { title: string; detail: string };

/** Cases the app can't calculate, or where no filing is needed. */
export function blockers(s: TaxSettings, year: number): Blocker[] {
  const out: Blocker[] = [];
  if (year !== SUPPORTED_YEAR)
    out.push({ title: `${year} isn't supported yet`, detail: `The tax rules are only built for ${SUPPORTED_YEAR}.` });
  if (s.method === 'modulos')
    out.push({ title: 'Módulos isn’t supported', detail: 'Estimación objetiva uses Modelo 131, not Modelo 130.' });
  if (s.agricultural !== 'no')
    out.push({
      title: 'Agricultural activity isn’t supported',
      detail: 'Agricultural, livestock, forestry or fishing activity uses other boxes of the form.',
    });
  if (s.foral && s.foral !== 'no')
    out.push({
      title: 'País Vasco and Navarra aren’t supported',
      detail:
        'There, income tax and IVA are run by the Haciendas Forales (Álava, Bizkaia, Gipuzkoa, Navarra) with their own forms and rules, not the AEAT’s Modelo 130.',
    });
  if (s.startedAfterQ1 === 'unsure' || (s.startedAfterQ1 === 'yes' && !s.startQuarter))
    out.push({
      title: 'Which quarter did you start in?',
      detail: 'If you registered as autónomo after March, choose the quarter you started in, so earlier quarters count as not filed.',
    });
  if (s.seventyPercentRule === 'yes')
    out.push({
      title: 'You probably don’t need to file Modelo 130',
      detail:
        'Professionals with at least 70% of last year’s professional income under retención are exempt. Check with your gestor.',
    });
  if (!s.autonomoIncome && s.incomeFrom !== 'invoices')
    out.push({ title: 'Choose your autónomo income', detail: 'Pick which income line is your self-employed income.' });
  return out;
}

export function quarterOf(month: string): Quarter {
  return (Math.floor((Number(month.slice(5, 7)) - 1) / 3) + 1) as Quarter;
}

/** The quarter to show by default: the current one, or Q4 of last year while its filing window (January) is open. */
export function defaultPeriod(today: Date): { year: number; quarter: Quarter } {
  const key = monthKey(today);
  const year = today.getFullYear();
  if (today.getMonth() === 0) return { year: year - 1, quarter: 4 };
  return { year, quarter: quarterOf(key) };
}

export type QuarterSource = 'filed' | 'estimated' | 'notRegistered';

/** First quarter with activity this year (1 unless the autónomo started after March). */
export const startQuarterOf = (s: TaxSettings): Quarter => (s.startedAfterQ1 === 'yes' && s.startQuarter ? s.startQuarter : 1);

const startMonthOf = (year: number, q: Quarter) => `${year}-${String((q - 1) * 3 + 1).padStart(2, '0')}`;

export type TrackerResult = {
  year: number;
  quarter: Quarter;
  result: Modelo130Result;
  income: Cents;
  expenses: Cents;
  /** Months counted, "YYYY-MM". */
  months: string[];
  /** Months in the period with no data entered. */
  missingMonths: string[];
  /** Where each earlier quarter's figures came from. */
  previousSources: QuarterSource[];
  prevYearUnsure: boolean;
  /** Set when income and expenses up to an earlier quarter come from that quarter's filed form. */
  seededFrom?: { quarter: 1 | 2 | 3; throughMonth: string };
  /** The activity hadn't started in this quarter: nothing to file. */
  beforeStart?: boolean;
};

/** Year-to-date totals taken from a filed form: income and expenses up to the end of its quarter. */
export type Seed = { quarter: 1 | 2 | 3; throughMonth: string; income: Cents; expenses: Cents };

/**
 * Deductible expenses behind a filed box 02. In estimación directa simplificada, box 02 also holds
 * the hard-to-justify allowance (Q1 to Q3: 5% of income minus expenses, at most €2,000), so it is
 * taken back out. Normal method or the art. 26 reduction: box 02 is the expenses as they are.
 */
export function expensesFromBox02(box01: Cents, box02: Cents, s: Pick<TaxSettings, 'method' | 'art26Reduction'>): Cents {
  if (s.method !== 'simplificada' || s.art26Reduction) return box02;
  // Allowance at its €2,000 cap?
  const capped = box02 - 200000;
  if (Math.round((box01 - capped) * 0.05) >= 200000) return capped;
  // Otherwise box02 = E + 5% × (box01 − E), so E = (box02 − 5% × box01) / 0.95.
  const uncapped = Math.round((box02 - 0.05 * box01) / 0.95);
  if (box01 - uncapped > 0) return uncapped;
  return box02; // no profit, so no allowance
}

/**
 * The latest filed quarter up to and including `quarter` whose cumulative boxes 01 and 02 are known.
 * Viewing a quarter that was itself filed rebuilds it from its own form.
 */
export function seedBefore(s: TaxSettings, year: number, quarter: Quarter): Seed | undefined {
  for (let q = Math.min(quarter, 3); q >= 1; q--) {
    const f = s.filed[q as 1 | 2 | 3];
    if (f && f.box01 !== undefined && f.box02 !== undefined)
      return {
        quarter: q as 1 | 2 | 3,
        throughMonth: `${year}-${String(q * 3).padStart(2, '0')}`,
        income: f.box01,
        expenses: expensesFromBox02(f.box01, f.box02, s),
      };
  }
  return undefined;
}

/**
 * Cumulative autónomo income and deductible expenses from January up to and including `lastMonth`.
 * With a seed, the months up to the seed's quarter come from the filed form instead of the app's data.
 */
export function totalsUpTo(data: BudgetData, s: TaxSettings, year: number, lastMonth: string, seed?: Seed) {
  const firstMonth = startMonthOf(year, startQuarterOf(s));
  const useSeed = seed && seed.throughMonth <= lastMonth ? seed : undefined;
  let income = useSeed?.income ?? 0;
  let expenses = useSeed?.expenses ?? 0;
  const months: string[] = [];
  const missing: string[] = [];
  for (let m = 1; m <= 12; m++) {
    const key = `${year}-${String(m).padStart(2, '0')}`;
    if (key > lastMonth) break;
    if (key < firstMonth) continue; // before the activity started
    months.push(key);
    if (useSeed && key <= useSeed.throughMonth) continue;
    const rec = data.months[key];
    if (!rec) {
      missing.push(key);
      continue;
    }
    if (s.incomeFrom !== 'invoices')
      income += rec.incomes.filter((i) => i.name === s.autonomoIncome).reduce((t, i) => t + i.amount, 0);
    expenses += [...rec.expenses, ...rec.oneOffs].reduce((t, e) => t + irpfExpense(e, s.ivaRegime ?? 'general'), 0);
  }
  if (s.incomeFrom === 'invoices') {
    const from = useSeed ? nextMonthStart(useSeed.throughMonth) : `${firstMonth}-01`;
    if (from <= `${lastMonth}-31`) income += invoiceIncome(data, from, `${lastMonth}-31`).base;
  }
  return { income, expenses, months, missing };
}

const nextMonthStart = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
};

/** Box 06: retenciones from 1 January. From invoices when they are the income source, otherwise as typed in. */
export function retencionesUpTo(data: BudgetData, s: TaxSettings, year: number, lastMonth: string): Cents {
  if (s.incomeFrom !== 'invoices') return s.retenciones;
  return invoiceIncome(data, `${year}-01-01`, `${lastMonth}-31`).retencion;
}

/**
 * Retenciones for an earlier quarter when they were typed in as one year-to-date total: shared out
 * in proportion to income (exact when the same retención % applies all year). Without this, an earlier
 * quarter estimated with no retenciones has a box 07 that is too high, box 05 grows by the same amount
 * and the retenciones end up counted twice.
 */
export function typedRetencionesShare(total: Cents, incomeThen: Cents, incomeNow: Cents): Cents {
  if (total <= 0 || incomeNow <= 0 || incomeThen <= 0) return 0;
  return Math.round((total * Math.min(incomeThen, incomeNow)) / incomeNow);
}

const zeroResult = (): Modelo130Result => ({
  allowance: 0,
  allowanceRule: 'Activity not started yet',
  rate: 0.2,
  box01: 0, box02: 0, box03: 0, box04: 0, box05: 0, box06: 0, box07: 0, box12: 0, box13: 0, box14: 0,
  box15: 0, box16: 0, box17: 0, box18: 0, box19: 0, toPay: 0, toDeductLater: 0,
});

/**
 * Live estimate for `quarter`: counts months up to today if the quarter is still running.
 * Earlier quarters use the filed figures when given, otherwise they're estimated from the app's data.
 */
export function trackQuarter(
  data: BudgetData,
  s: TaxSettings,
  year: number,
  quarter: Quarter,
  today: Date,
): TrackerResult {
  const currentMonth = monthKey(today);
  const previous: FiledQuarter[] = [];
  const previousSources: QuarterSource[] = [];
  // No activity last year counts as 0 € (full €100 minoración); 'unsure' applies none.
  const prevYearNetIncome = s.prevYear.kind === 'amount' ? s.prevYear.amount : s.prevYear.kind === 'none' ? 0 : null;
  const start = startQuarterOf(s);
  const quarterEnd = `${year}-${String(quarter * 3).padStart(2, '0')}`;
  const lastMonth = currentMonth < quarterEnd ? currentMonth : quarterEnd;
  if (quarter < start)
    return {
      year,
      quarter,
      result: zeroResult(),
      income: 0,
      expenses: 0,
      months: [],
      missingMonths: [],
      previousSources: Array.from({ length: quarter - 1 }, () => 'notRegistered' as const),
      prevYearUnsure: false,
      beforeStart: true,
    };
  // Year-to-date retenciones typed in, and the income they go with, for sharing them out over earlier quarters.
  const typedTotal = s.incomeFrom !== 'invoices' ? s.retenciones : 0;
  const incomeNow = typedTotal > 0 ? totalsUpTo(data, s, year, lastMonth, seedBefore(s, year, quarter)).income : 0;
  const common = {
    year,
    simplified: s.method === 'simplificada',
    art26Reduction: s.art26Reduction,
    prevYearNetIncome,
  };
  const rateFor = (q: Quarter) => s.reducedRate === 'ceutaMelilla' || (s.reducedRate === 'laPalma' && q >= 3);

  for (let q = 1 as Quarter; q < quarter; q = (q + 1) as Quarter) {
    if (q < start) {
      // No Modelo 130 existed for this quarter.
      previous.push({ box07: 0, box15: 0, box16: 0, box19: 0 });
      previousSources.push('notRegistered');
      continue;
    }
    const filed = s.filed[q as 1 | 2 | 3];
    if (filed) {
      previous.push(filed);
      previousSources.push('filed');
      continue;
    }
    const t = totalsUpTo(data, s, year, `${year}-${String(q * 3).padStart(2, '0')}`, seedBefore(s, year, q));
    const r = computeModelo130({
      ...common,
      quarter: q,
      income: t.income,
      expenses: t.expenses,
      retenciones:
        s.incomeFrom === 'invoices'
          ? retencionesUpTo(data, s, year, `${year}-${String(q * 3).padStart(2, '0')}`)
          : typedRetencionesShare(typedTotal, t.income, incomeNow),
      reducedRate: rateFor(q),
      previous: [...previous],
    });
    previous.push({ box07: r.box07, box15: r.box15, box16: r.box16, box19: r.box19 });
    previousSources.push('estimated');
  }

  const seed = seedBefore(s, year, quarter);
  const t = totalsUpTo(data, s, year, lastMonth, seed);
  const result = computeModelo130({
    ...common,
    quarter,
    income: t.income,
    expenses: t.expenses,
    retenciones: retencionesUpTo(data, s, year, lastMonth),
    reducedRate: rateFor(quarter),
    previous,
  });
  return {
    year,
    quarter,
    result,
    income: t.income,
    expenses: t.expenses,
    months: t.months,
    missingMonths: t.missing,
    previousSources,
    prevYearUnsure: s.prevYear.kind === 'unsure',
    seededFrom: seed && seed.throughMonth <= lastMonth ? { quarter: seed.quarter, throughMonth: seed.throughMonth } : undefined,
  };
}
