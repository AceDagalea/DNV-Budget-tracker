import type { Cents } from './money';

export type LineItem = {
  id: string;
  name: string;
  amount: Cents;
  /** Expenses only: share of the amount that is tax deductible, 0 < percent <= 100. Absent = not deductible. */
  deductiblePercent?: number;
};

/** The tax-deductible part of an item, in cents (rounded half up). */
export function deductibleAmount(item: LineItem): Cents {
  if (!item.deductiblePercent) return 0;
  return Math.round((item.amount * item.deductiblePercent) / 100);
}

export const sumDeductible = (items: LineItem[]): Cents => items.reduce((t, i) => t + deductibleAmount(i), 0);

/** Parse a percentage like "30", "33.5" or "33,5". Returns null unless 0 < value <= 100 with at most 2 decimals. */
export function parsePercent(input: string): number | null {
  const s = input.replace(/[%\s]/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && n <= 100 ? n : null;
}

/** One month of budget data. Each month keeps its own copy so editing now never rewrites history. */
export type MonthRecord = {
  /** "YYYY-MM" */
  month: string;
  incomes: LineItem[];
  expenses: LineItem[];
};

export type BudgetData = {
  version: 1;
  months: Record<string, MonthRecord>;
};

export const emptyData = (): BudgetData => ({ version: 1, months: {} });

export function monthKey(date: Date): string {
  const m = (date.getMonth() + 1).toString().padStart(2, '0');
  return `${date.getFullYear()}-${m}`;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export const sum = (items: LineItem[]): Cents => items.reduce((t, i) => t + i.amount, 0);

export type MonthSummary = {
  month: string;
  income: Cents;
  expenses: Cents;
  /** Income minus fixed expenses: what's left to save or spend. */
  leftover: Cents;
  /** Tax-deductible part of the fixed expenses. */
  deductible: Cents;
};

export function summarize(record: MonthRecord): MonthSummary {
  const income = sum(record.incomes);
  const expenses = sum(record.expenses);
  return { month: record.month, income, expenses, leftover: income - expenses, deductible: sumDeductible(record.expenses) };
}

let counter = 0;
export function newId(): string {
  counter = (counter + 1) % 1e6;
  return `${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Return data that is guaranteed to contain a record for `month`.
 * A new month starts as a copy of the most recent earlier month, since fixed expenses
 * and income usually carry over. A month with no earlier data starts empty.
 */
export function ensureMonth(data: BudgetData, month: string): BudgetData {
  if (data.months[month]) return data;
  const earlier = Object.keys(data.months)
    .filter((k) => k < month)
    .sort();
  const source = earlier.length ? data.months[earlier[earlier.length - 1]] : undefined;
  const record: MonthRecord = {
    month,
    incomes: source ? source.incomes.map((i) => ({ ...i, id: newId() })) : [],
    expenses: source ? source.expenses.map((i) => ({ ...i, id: newId() })) : [],
  };
  return { ...data, months: { ...data.months, [month]: record } };
}

export type ListKind = 'incomes' | 'expenses';

export function upsertItem(
  data: BudgetData,
  month: string,
  kind: ListKind,
  item: LineItem,
): BudgetData {
  const withMonth = ensureMonth(data, month);
  const record = withMonth.months[month];
  const list = record[kind];
  const exists = list.some((i) => i.id === item.id);
  const nextList = exists ? list.map((i) => (i.id === item.id ? item : i)) : [...list, item];
  return {
    ...withMonth,
    months: { ...withMonth.months, [month]: { ...record, [kind]: nextList } },
  };
}

export function removeItem(data: BudgetData, month: string, kind: ListKind, id: string): BudgetData {
  const record = data.months[month];
  if (!record) return data;
  return {
    ...data,
    months: { ...data.months, [month]: { ...record, [kind]: record[kind].filter((i) => i.id !== id) } },
  };
}

/** All months, newest first, with totals and a running savings total (oldest to newest). */
export function history(data: BudgetData): (MonthSummary & { cumulativeSavings: Cents })[] {
  const keys = Object.keys(data.months).sort();
  let running = 0;
  const rows = keys.map((k) => {
    const s = summarize(data.months[k]);
    running += s.leftover;
    return { ...s, cumulativeSavings: running };
  });
  return rows.reverse();
}

/** Validate data loaded from storage; returns empty data if it's unreadable. */
export function parseStored(raw: string | null): BudgetData {
  if (!raw) return emptyData();
  try {
    const parsed = JSON.parse(raw);
    if (parsed && parsed.version === 1 && typeof parsed.months === 'object') return parsed as BudgetData;
  } catch {
    // fall through
  }
  return emptyData();
}
