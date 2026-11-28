import { BudgetData, LineItem, ListKind, ensureMonth, newId, upsertItem } from './budget';
import { guessCategory } from './categories';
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
    next = upsertItem(next, month, kind, existing ? { ...existing, amount } : { id: newId(), name: clean, amount, ...extra });
  };
  answers.people.forEach((p) => put('incomes', p.name, p.amount));
  answers.bills.forEach((b) => put('expenses', b.name, b.amount, { category: guessCategory(b.name) }));
  return next;
}
