import { tr } from '../../i18n';
import type { Quarter } from '../../lib/tax/modelo130';
import { type TaxSettings, startQuarterOf } from '../../lib/tax/tracker';

export type StepKey = 'income' | 'iva' | 'profit' | 'filed';
export type Step = { key: StepKey; title: string; done: boolean };

/** The setup as numbered steps. Only reads the settings: whether each step is done comes from what's already saved. */
export function setupSteps(tax: TaxSettings, filedUpTo: Quarter): Step[] {
  const steps: Step[] = [
    { key: 'income', title: tr('Choose your self-employed income'), done: tax.incomeFrom === 'invoices' || !!tax.autonomoIncome },
    { key: 'iva', title: tr('Tell us about IVA'), done: tax.ivaRegime !== undefined },
    { key: 'profit', title: tr('How your tax is worked out'), done: tax.prevYear.kind !== 'unsure' },
  ];
  const past = ([1, 2, 3] as const).filter((q) => q < filedUpTo && q >= startQuarterOf(tax));
  if (past.length > 0) {
    steps.push({
      key: 'filed',
      title:
        past.length === 1
          ? tr('Q{q}: paid or not?', { q: past[0] })
          : tr('Q{a}–Q{b}: paid or not?', { a: past[0], b: past[past.length - 1] }),
      done: past.every((q) => !!tax.filed[q]),
    });
  }
  return steps;
}


/** Quarters whose filing window has passed this year (they can have a filed form). */
export function filedUpToFor(period: { year: number; quarter: Quarter }, year: number): Quarter {
  return year < period.year ? 4 : year === period.year ? period.quarter : 1;
}
