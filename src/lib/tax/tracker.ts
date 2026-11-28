/**
 * Turns the budget data into Modelo 130 inputs: a live estimate for a quarter, from the months entered so far.
 */
import { BudgetData, deductibleAmount, monthKey } from '../budget';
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
  if (s.startedAfterQ1 !== 'no')
    out.push({
      title: 'Starting mid-year isn’t supported yet',
      detail: 'If you registered as autónomo after the first quarter, quarters before that don’t exist.',
    });
  if (s.seventyPercentRule === 'yes')
    out.push({
      title: 'You probably don’t need to file Modelo 130',
      detail:
        'Professionals with at least 70% of last year’s professional income under retención are exempt. Check with your gestor.',
    });
  if (!s.autonomoIncome)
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

export type QuarterSource = 'filed' | 'estimated';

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
};

/** Cumulative autónomo income and deductible expenses from January up to and including `lastMonth`. */
export function totalsUpTo(data: BudgetData, s: TaxSettings, year: number, lastMonth: string) {
  let income = 0;
  let expenses = 0;
  const months: string[] = [];
  const missing: string[] = [];
  for (let m = 1; m <= 12; m++) {
    const key = `${year}-${String(m).padStart(2, '0')}`;
    if (key > lastMonth) break;
    months.push(key);
    const rec = data.months[key];
    if (!rec) {
      missing.push(key);
      continue;
    }
    income += rec.incomes.filter((i) => i.name === s.autonomoIncome).reduce((t, i) => t + i.amount, 0);
    expenses += [...rec.expenses, ...rec.oneOffs].reduce((t, e) => t + deductibleAmount(e), 0);
  }
  return { income, expenses, months, missing };
}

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
  const prevYearNetIncome =
    s.prevYear.kind === 'amount' ? s.prevYear.amount : null; // 'none' and 'unsure' both give no minoración
  const common = {
    year,
    simplified: s.method === 'simplificada',
    art26Reduction: s.art26Reduction,
    prevYearNetIncome,
  };
  const rateFor = (q: Quarter) => s.reducedRate === 'ceutaMelilla' || (s.reducedRate === 'laPalma' && q >= 3);

  for (let q = 1 as Quarter; q < quarter; q = (q + 1) as Quarter) {
    const filed = s.filed[q as 1 | 2 | 3];
    if (filed) {
      previous.push(filed);
      previousSources.push('filed');
      continue;
    }
    const t = totalsUpTo(data, s, year, `${year}-${String(q * 3).padStart(2, '0')}`);
    const r = computeModelo130({
      ...common,
      quarter: q,
      income: t.income,
      expenses: t.expenses,
      retenciones: 0,
      reducedRate: rateFor(q),
      previous: [...previous],
    });
    previous.push({ box07: r.box07, box15: r.box15, box16: r.box16, box19: r.box19 });
    previousSources.push('estimated');
  }

  const quarterEnd = `${year}-${String(quarter * 3).padStart(2, '0')}`;
  const lastMonth = currentMonth < quarterEnd ? currentMonth : quarterEnd;
  const t = totalsUpTo(data, s, year, lastMonth);
  const result = computeModelo130({
    ...common,
    quarter,
    income: t.income,
    expenses: t.expenses,
    retenciones: s.retenciones,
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
  };
}
