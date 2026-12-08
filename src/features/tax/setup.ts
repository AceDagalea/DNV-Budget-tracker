import { tr } from '../../i18n';
import type { Quarter } from '../../lib/tax/modelo130';
import type { TaxSettings } from '../../lib/tax/tracker';

export type StepKey = 'income' | 'iva' | 'profit' | 'filed';
export type Step = { key: StepKey; title: string; done: boolean };

/** The setup as numbered steps. Only reads the settings: whether each step is done comes from what's already saved. */
export function setupSteps(tax: TaxSettings, filedUpTo: Quarter): Step[] {
  const steps: Step[] = [
    { key: 'income', title: tr('Choose your self-employed income'), done: tax.incomeFrom === 'invoices' || !!tax.autonomoIncome },
    { key: 'iva', title: tr('Tell us about IVA'), done: tax.ivaRegime !== undefined },
    { key: 'profit', title: tr('How your tax is worked out'), done: tax.prevYear.kind !== 'unsure' },
  ];
  if (filedUpTo > 1) {
    const past = ([1, 2, 3] as const).filter((q) => q < filedUpTo);
    steps.push({
      key: 'filed',
      title: past.length === 1 ? tr('Q1: paid or not?') : tr('Q1–Q{n}: paid or not?', { n: past.length }),
      done: past.every((q) => !!tax.filed[q]),
    });
  }
  return steps;
}


/** Quarters whose filing window has passed this year (they can have a filed form). */
export function filedUpToFor(period: { year: number; quarter: Quarter }, year: number): Quarter {
  return year < period.year ? 4 : year === period.year ? period.quarter : 1;
}
