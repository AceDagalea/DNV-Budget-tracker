import { BudgetData, LineItem, ListKind, ensureMonth, newId, upsertItem } from './budget';
import { guessBusinessPercent, guessCategory } from './categories';
import type { Cents } from './money';

export type OnboardingAnswers = {
  people: { name: string; amount: Cents }[];
  bills: { name: string; amount: Cents }[];
};

/**
 * Save what was entered during setup into `month`. Names that already exist in that month
 * are updated rather than added twice, so running the setup again is safe.
 */
export function applyOnboarding(data: BudgetData, month: string, answers: OnboardingAnswers): BudgetData {
  let next = ensureMonth(data, month);
  const put = (kind: ListKind, name: string, amount: Cents, extra: Partial<LineItem> = {}) => {
    const clean = name.trim();
    if (!clean) return;
    const existing = next.months[month][kind].find((i) => i.name.trim().toLowerCase() === clean.toLowerCase());
    const item = existing ? { ...existing, amount } : { id: newId(), name: clean, amount, ...extra };
    // The autónomo fee is a business expense: mark it so it reaches the Tax tab (unless set by hand already).
    if (kind === 'expenses' && item.deductiblePercent === undefined && extra.deductiblePercent !== undefined)
      item.deductiblePercent = extra.deductiblePercent;
    next = upsertItem(next, month, kind, item);
  };
  answers.people.forEach((p) => put('incomes', p.name, p.amount));
  answers.bills.forEach((b) =>
    put('expenses', b.name, b.amount, { category: guessCategory(b.name), deductiblePercent: guessBusinessPercent(b.name) }),
  );
  return next;
}
