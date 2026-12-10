import { getLanguage, monthName } from '../i18n';
import { carryFundLines, type SinkingFund } from './funds';
import type { Goal } from './goals';
import type { BusinessProfile, Client, Invoice } from './invoices/types';
import type { BillingRecord } from './invoices/verifactu';
import type { Cents } from './money';

export type LineItem = {
  id: string;
  name: string;
  amount: Cents;
  /** Expenses only: share of the amount that is tax deductible, 0 < percent <= 100. Absent = not deductible. */
  deductiblePercent?: number;
  /**
   * Expenses only: name of the income this is paid from. Matched by name so it survives
   * the month-to-month copy. Absent (or a name that no longer exists) = shared, split by income.
   */
  paidFrom?: string;
  /** Category id (see ./categories). */
  category?: string;
  /** One-offs: day it happened, "YYYY-MM-DD". */
  date?: string;
  /** Set when the item was filled in from a scanned receipt: the shop and each line on it. */
  receipt?: ReceiptDetails;
  /**
   * Expenses only: IVA rate included in `amount` (21, 10, 4 or 0). Absent = no IVA on it, or not known.
   * For an IVA-registered autónomo the IVA part of a business expense is claimed on Modelo 303
   * and only the base counts as an expense on Modelo 130.
   */
  ivaRate?: number;
  /**
   * Bills only: a spending budget filled in with receipts during the month (e.g. Groceries).
   * `amount` is the budget. Carries over to new months; its receipts don't.
   */
  tracked?: boolean;
  /** Spending only: id of the tracked bill in the same month whose budget this receipt counts against. */
  budget?: string;
  /** Bills: the monthly set-aside for this sinking fund. Spending: extra money put into it. See ./funds. */
  fund?: string;
  /** Spending only: paid out of this sinking fund, so it doesn't count against the month again. */
  fromFund?: string;
};

export type ReceiptDetails = {
  shop?: string;
  /** Lines as printed; discounts are negative. */
  lines: { name: string; amount: Cents }[];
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
  /** Fixed (recurring) expenses: carried over into new months. */
  expenses: LineItem[];
  /** One-off expenses for this month only: never carried over. */
  oneOffs: LineItem[];
};

export type BudgetData = {
  version: 1;
  months: Record<string, MonthRecord>;
  /** Tax tracker settings (shape defined in ./tax/tracker). Stored as-is. */
  tax?: unknown;
  prefs?: Prefs;
  /** The autónomo's business details, printed on invoices. */
  business?: BusinessProfile;
  clients?: Client[];
  /** Invoices issued in the app and invoices logged from elsewhere. */
  invoices?: Invoice[];
  /** Veri*factu billing records, append-only, oldest first. */
  billingLog?: BillingRecord[];
  /** Savings goals. */
  goals?: Goal[];
  /** Sinking funds (see ./funds). */
  funds?: SinkingFund[];
};

export type Prefs = {
  /** Old light/dark choice. Cuenta is light only, so this is no longer used. */
  appearance: 'system' | 'light' | 'dark';
  /** How shared costs are split between incomes. */
  split: 'income' | 'equal';
  onboarded: boolean;
  /** Name of the person using this phone, for smart defaults. */
  me?: string;
  /** Bought premium. Set by the paywall once it exists. */
  premium?: boolean;
  /** Development builds only: false turns the maker unlock off to see the free app. See ./premium. */
  makerUnlock?: boolean;
  /** Old colour scheme id, from before the Cuenta look. No longer used. */
  theme?: string;
  /** Text size on this phone: scales all text by 1, 1.15 or 1.3. Absent = standard. */
  textSize?: 'standard' | 'large' | 'larger';
  /** Budget shared with a partner: shows both people and splits shared costs. Absent = decide from the data. */
  partner?: boolean;
  /** App language. Absent = follow the phone (Spanish unless the phone is set to another language). */
  language?: 'es' | 'en';
  /** Development builds only: false hides invoice issuing. See ./invoices/issuing. */
  invoiceIssuing?: boolean;
  /** Tax deadline reminders on this phone. */
  reminders?: { on: boolean; daysBefore: number[]; hour: number };
  /** Ask for Face ID / fingerprint when the app opens. */
  lock?: boolean;
  /** Privacy mode: show amounts as dots on this phone. */
  hideAmounts?: boolean;
};

/** Whether the budget is shared with a partner: the setting if set, otherwise true once there are two incomes. */
export function partnerOn(prefs: Prefs, record: MonthRecord | undefined): boolean {
  if (prefs.partner !== undefined) return prefs.partner;
  return new Set((record?.incomes ?? []).map((i) => i.name)).size >= 2;
}

/** Whose income counts when the budget is not shared: the person using this phone, else the first income. */
export function soloName(prefs: Prefs, record: MonthRecord | undefined): string | undefined {
  const names = (record?.incomes ?? []).map((i) => i.name);
  return prefs.me && names.includes(prefs.me) ? prefs.me : names[0];
}

/**
 * The month as the budget shows it. With the partner budget off ("Just me"), only this person's
 * income counts, so a partner's income entered earlier doesn't inflate what's left.
 */
export function budgetRecord(prefs: Prefs, record: MonthRecord): MonthRecord {
  if (partnerOn(prefs, record)) return record;
  const me = soloName(prefs, record);
  return { ...record, incomes: record.incomes.filter((i) => i.name === me) };
}

/** All months as the budget shows them (see budgetRecord). */
export function budgetData(prefs: Prefs, data: BudgetData): BudgetData {
  if (prefs.partner !== false) return data;
  const months: Record<string, MonthRecord> = {};
  for (const [k, m] of Object.entries(data.months)) months[k] = budgetRecord(prefs, m);
  return { ...data, months };
}

export const defaultPrefs = (): Prefs => ({ appearance: 'system', split: 'income', onboarded: false });

export const emptyData = (): BudgetData => ({ version: 1, months: {} });

export function monthKey(date: Date): string {
  const m = (date.getMonth() + 1).toString().padStart(2, '0');
  return `${date.getFullYear()}-${m}`;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** Three-letter month name for a "YYYY-MM" key, e.g. "2026-03" -> "Mar". */
export function monthShort(key: string): string {
  return MONTH_NAMES[Number(key.split('-')[1]) - 1].slice(0, 3);
}

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  if (getLanguage() === 'es') {
    const name = monthName(m);
    return `${name[0].toUpperCase()}${name.slice(1)} ${y}`;
  }
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export const sum = (items: LineItem[]): Cents => items.reduce((t, i) => t + i.amount, 0);

/** The tracked bill (spending budget) this one-off counts against, if it still exists in the month. */
export function budgetOf(record: MonthRecord, item: LineItem): LineItem | undefined {
  if (!item.budget) return undefined;
  return record.expenses.find((e) => e.id === item.budget && e.tracked);
}

/** Receipts counted against a tracked bill, newest first. */
export function budgetReceipts(record: MonthRecord, billId: string): LineItem[] {
  return record.oneOffs
    .filter((o) => o.budget === billId && budgetOf(record, o))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
}

export type BudgetProgress = { budget: Cents; spent: Cents; left: Cents; receipts: LineItem[] };

/** How a tracked bill's budget is going: spent so far and what's left (negative when over). */
export function budgetProgress(record: MonthRecord, bill: LineItem): BudgetProgress {
  const receipts = budgetReceipts(record, bill.id);
  const spent = sum(receipts);
  return { budget: bill.amount, spent, left: bill.amount - spent, receipts };
}

/**
 * What a bill costs this month. A tracked budget costs the budget, or what was spent if that's more,
 * so receipts in it aren't counted twice and overspending still shows.
 */
export function billCost(record: MonthRecord, bill: LineItem): Cents {
  return bill.tracked ? Math.max(bill.amount, budgetProgress(record, bill).spent) : bill.amount;
}

/**
 * Spending that counts against the month: not inside a budget (receipts in a budget are counted by
 * their bill) and not paid from a sinking fund (that money was set aside in earlier months).
 */
export const looseSpending = (record: MonthRecord): LineItem[] => record.oneOffs.filter((o) => !budgetOf(record, o) && !o.fromFund);

/** Spending paid out of a sinking fund this month. */
export const fundSpending = (record: MonthRecord): LineItem[] => record.oneOffs.filter((o) => !!o.fromFund);

export type MonthSummary = {
  month: string;
  income: Cents;
  /** Fixed expenses only. A tracked budget counts as its budget, or what was spent if more. */
  expenses: Cents;
  /** One-off expenses this month that aren't inside a budget. */
  oneOff: Cents;
  /** Income minus fixed and one-off expenses: what's left to save. */
  leftover: Cents;
  /** Tax-deductible part of fixed and one-off expenses. */
  deductible: Cents;
};

export function summarize(record: MonthRecord): MonthSummary {
  const income = sum(record.incomes);
  const expenses = record.expenses.reduce((t, e) => t + billCost(record, e), 0);
  const oneOff = sum(looseSpending(record));
  return {
    month: record.month,
    income,
    expenses,
    oneOff,
    leftover: income - expenses - oneOff,
    deductible: sumDeductible(record.expenses) + sumDeductible(record.oneOffs),
  };
}

export type PersonBreakdown = {
  name: string;
  income: Cents;
  /** Expenses paid only from this income. */
  own: Cents;
  /** This person's part of the shared expenses, in proportion to income. */
  sharedPart: Cents;
  left: Cents;
};

/**
 * What each income has left after its own expenses and its share of shared ones.
 * Shared expenses are split in proportion to income (equally if there's no income),
 * and the parts always add up exactly to the shared total.
 */
export function perPerson(
  record: MonthRecord,
  split: 'income' | 'equal' = 'income',
): { people: PersonBreakdown[]; shared: Cents } {
  const names = record.incomes.map((i) => i.name);
  // A budget counts once, at its cost, and is paid like the bill; the receipts inside it don't count again.
  const all = [...record.expenses.map((e) => ({ ...e, amount: billCost(record, e) })), ...looseSpending(record)];
  const isOwn = (e: LineItem) => e.paidFrom !== undefined && names.includes(e.paidFrom);
  const shared = sum(all.filter((e) => !isOwn(e)));
  const totalIncome = sum(record.incomes);
  const n = record.incomes.length;

  // Largest-remainder split so the cents add up exactly.
  const raw = record.incomes.map((i) =>
    split === 'income' && totalIncome > 0 ? (shared * i.amount) / totalIncome : n ? shared / n : 0,
  );
  const parts = raw.map(Math.floor);
  let remainder = shared - parts.reduce((a, b) => a + b, 0);
  const order = raw.map((r, idx) => [r - Math.floor(r), idx] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; remainder > 0 && n > 0; k = (k + 1) % n, remainder--) parts[order[k][1]]++;

  const people = record.incomes.map((i, idx) => {
    // If two incomes share a name, the first one owns the expenses.
    const own = names.indexOf(i.name) === idx ? sum(all.filter((e) => isOwn(e) && e.paidFrom === i.name)) : 0;
    return { name: i.name, income: i.amount, own, sharedPart: parts[idx], left: i.amount - own - parts[idx] };
  });
  return { people, shared };
}

export const emptyMonth = (month: string): MonthRecord => ({ month, incomes: [], expenses: [], oneOffs: [] });

let counter = 0;
export function newId(): string {
  counter = (counter + 1) % 1e6;
  return `${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Copied items get an id made from the original's id and the new month, not a random one.
 * Two synced phones that both open a new month then make the same copies with the same ids,
 * so the month doesn't end up with every fixed expense twice.
 */
export function copiedId(sourceId: string, month: string): string {
  // FNV-1a, twice with different seeds, for a 64-bit id that stays short.
  const text = `${sourceId}>${month}`;
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ ch, 0x01000193) ^ (h2 >>> 15);
  }
  return `c${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

function copyItems(items: LineItem[], month: string): LineItem[] {
  return items.map((i) => ({ ...i, id: copiedId(i.id, month) }));
}

function withNewMonth(data: BudgetData, month: string, source?: MonthRecord): BudgetData {
  // Income and fixed expenses carry over; one-off expenses belong to their own month only.
  const record: MonthRecord = {
    month,
    incomes: source ? copyItems(source.incomes, month) : [],
    expenses: source ? carryFundLines(data, month, copyItems(source.expenses, month)) : [],
    oneOffs: [],
  };
  return { ...data, months: { ...data.months, [month]: record } };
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
  return withNewMonth(data, month, earlier.length ? data.months[earlier[earlier.length - 1]] : undefined);
}

/** The closest month to `month` that has data: the latest earlier one, otherwise the earliest later one. */
export function nearestMonth(data: BudgetData, month: string): string | undefined {
  const keys = Object.keys(data.months)
    .filter((k) => k !== month)
    .sort();
  const earlier = keys.filter((k) => k < month);
  return earlier.length ? earlier[earlier.length - 1] : keys.find((k) => k > month);
}

/**
 * Add a month (for example a past month being filled in afterwards).
 * 'copy' starts it with the income and fixed expenses of the nearest month that has data; 'empty' starts blank.
 * An existing month is left untouched.
 */
export function addMonth(data: BudgetData, month: string, mode: 'copy' | 'empty'): BudgetData {
  if (data.months[month]) return data;
  const source = mode === 'copy' ? nearestMonth(data, month) : undefined;
  return withNewMonth(data, month, source ? data.months[source] : undefined);
}

export function deleteMonth(data: BudgetData, month: string): BudgetData {
  if (!data.months[month]) return data;
  const months = { ...data.months };
  delete months[month];
  return { ...data, months };
}

export type ListKind = 'incomes' | 'expenses' | 'oneOffs';

export function upsertItem(
  data: BudgetData,
  month: string,
  kind: ListKind,
  item: LineItem,
): BudgetData {
  const withMonth = ensureMonth(data, month);
  const record = withMonth.months[month];
  const list = record[kind];
  const previous = list.find((i) => i.id === item.id);
  const nextList = previous ? list.map((i) => (i.id === item.id ? item : i)) : [...list, item];
  let next: MonthRecord = { ...record, [kind]: nextList };
  // Renaming an income keeps the expenses that were paid from it pointing at it.
  if (kind === 'incomes' && previous && previous.name !== item.name) {
    const relink = (items: LineItem[]) =>
      items.map((e) => (e.paidFrom === previous.name ? { ...e, paidFrom: item.name } : e));
    next = { ...next, expenses: relink(next.expenses), oneOffs: relink(next.oneOffs) };
  }
  return { ...withMonth, months: { ...withMonth.months, [month]: next } };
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
/** Whether saved data can be read. Data that can't is kept aside rather than overwritten. */
export function storedIsReadable(raw: string | null): boolean {
  if (!raw) return true;
  try {
    const parsed = JSON.parse(raw);
    return !!parsed && parsed.version === 1 && !!parsed.months && typeof parsed.months === 'object';
  } catch {
    return false;
  }
}

export function parseStored(raw: string | null): BudgetData {
  if (!raw) return emptyData();
  try {
    const parsed = JSON.parse(raw);
    if (parsed && parsed.version === 1 && parsed.months && typeof parsed.months === 'object') {
      // Older saves have no one-off list; fill in anything missing.
      const months: Record<string, MonthRecord> = {};
      for (const [key, m] of Object.entries(parsed.months as Record<string, Partial<MonthRecord>>)) {
        months[key] = { ...emptyMonth(key), ...m, month: key } as MonthRecord;
      }
      const out: BudgetData = { version: 1, months };
      if (parsed.tax) out.tax = parsed.tax;
      if (parsed.prefs) out.prefs = { ...defaultPrefs(), ...parsed.prefs };
      if (parsed.business && typeof parsed.business === 'object') out.business = parsed.business;
      for (const key of ['clients', 'invoices', 'billingLog', 'goals', 'funds'] as const)
        if (Array.isArray(parsed[key])) (out as Record<string, unknown>)[key] = parsed[key];
      return out;
    }
  } catch {
    // fall through
  }
  return emptyData();
}

/** "YYYY-MM" key shifted by a number of months. */
export function shiftMonth(key: string, by: number): string {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + by, 1));
}

/** Leftover per month for the last `count` months up to and including `month` (missing months are null). */
export function savingsTrend(data: BudgetData, month: string, count: number): { month: string; saved: Cents | null }[] {
  const out: { month: string; saved: Cents | null }[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const key = shiftMonth(month, -i);
    const rec = data.months[key];
    out.push({ month: key, saved: rec ? summarize(rec).leftover : null });
  }
  return out;
}

/** Most recently used names for a list, newest month first, each with its last-used settings. */
export function recentItems(data: BudgetData, kind: ListKind, limit = 6): LineItem[] {
  const seen = new Set<string>();
  const out: LineItem[] = [];
  for (const key of Object.keys(data.months).sort().reverse()) {
    const list = [...data.months[key][kind]].reverse();
    for (const item of list) {
      const k = item.name.trim().toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(item);
      if (out.length >= limit) return out;
    }
  }
  return out;
}
