import { BudgetData, LineItem, ListKind, ensureMonth, newId, upsertItem } from './budget';
import { guessBusinessPercent, guessCategory, guessIvaRate } from './categories';
import type { Cents } from './money';

/**
 * Bills offered at setup, ready to fill in. Business ones come marked as business expenses:
 * the cuota de autónomo and the gestoría in full (art. 30.2.1ª LIRPF; no IVA on the cuota), and half of
 * phone and internet as a common starting point for a line shared with private use (change it to your
 * real share). Amounts start empty; only bills with an amount are added.
 */
/** `tracked`: offered as a spending budget filled in with receipts (see LineItem.tracked). */
export type DefaultBill = { name: string; category: string; businessPercent?: number; ivaRate?: number; tracked?: boolean };

export const DEFAULT_BILLS: DefaultBill[] = [
  { name: 'Rent or mortgage', category: 'home' },
  { name: 'Groceries', category: 'food', tracked: true },
  { name: 'Electricity', category: 'home' },
  { name: 'Water', category: 'home' },
  { name: 'Phone and internet', category: 'bills', businessPercent: 50, ivaRate: 21 },
  { name: 'Cuota de autónomo', category: 'work', businessPercent: 100, ivaRate: 0 },
  { name: 'Gestoría', category: 'work', businessPercent: 100, ivaRate: 21 },
  { name: 'Car insurance', category: 'transport' },
  { name: 'Health insurance', category: 'health' },
  { name: 'Gym', category: 'health' },
  { name: 'Streaming', category: 'fun' },
];

export type OnboardingAnswers = {
  people: { name: string; amount: Cents }[];
  bills: { name: string; amount: Cents; businessPercent?: number }[];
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
    if (kind === 'expenses' && item.deductiblePercent === undefined && extra.deductiblePercent !== undefined) {
      item.deductiblePercent = extra.deductiblePercent;
      if (extra.ivaRate !== undefined) item.ivaRate = extra.ivaRate;
    }
    if (item.ivaRate === undefined) delete item.ivaRate;
    if (item.deductiblePercent === undefined) delete item.deductiblePercent;
    next = upsertItem(next, month, kind, item);
  };
  answers.people.forEach((p) => put('incomes', p.name, p.amount));
  answers.bills.forEach((b) => {
    const known = DEFAULT_BILLS.find((d) => d.name.toLowerCase() === b.name.trim().toLowerCase());
    const pct = b.businessPercent ?? known?.businessPercent ?? guessBusinessPercent(b.name);
    put('expenses', b.name, b.amount, {
      category: known?.category ?? guessCategory(b.name),
      deductiblePercent: pct,
      ivaRate: pct ? (known?.ivaRate ?? guessIvaRate(b.name)) : undefined,
      ...(known?.tracked ? { tracked: true } : {}),
    });
  });
  return next;
}
