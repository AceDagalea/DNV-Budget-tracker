/**
 * Sinking funds: money put aside every month for a cost that's coming (car insurance, IBI,
 * Christmas, the quarterly tax payment). Stored in BudgetData.funds (synced item by item).
 *
 * Money moves only through ordinary month lines, so every month keeps its own history:
 *  - the monthly set-aside is a bill with `fund` set: it counts against that month like any bill;
 *  - extra money put in is spending with `fund` set: it also counts against its month;
 *  - paying the cost is spending with `fromFund` set: it comes out of the fund, not the month.
 * The balance is worked out from those lines, so nothing is ever stored twice.
 */
import type { BudgetData, LineItem, MonthRecord } from './budget';
import type { Cents } from './money';

export type FundRepeat = 'once' | 'yearly' | 'quarterly';

export type SinkingFund = {
  id: string;
  name: string;
  /** What the cost is each time it comes. */
  target: Cents;
  /** First month it's due, "YYYY-MM". Later due months follow from `repeat`. */
  due: string;
  repeat: FundRepeat;
  /** Already saved when the fund was started. */
  opening: Cents;
  /** Month the fund was started, "YYYY-MM": the opening amount counts from here. */
  start: string;
  category?: string;
  /** Paid from one person's income, like a bill (absent = shared). */
  paidFrom?: string;
  /** Started from the Tax pot template. */
  tax?: boolean;
  /** A one-time fund that has been paid: it no longer sets money aside. */
  closed?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type FundEntry = { month: string; kind: 'setAside' | 'extra' | 'paid'; item: LineItem };

const STEP: Record<FundRepeat, number> = { once: 0, yearly: 12, quarterly: 3 };

function shift(key: string, by: number): string {
  const [y, m] = key.split('-').map(Number);
  const t = y * 12 + (m - 1) + by;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/** Whole months from `from` to `to` ("YYYY-MM"), negative when `to` is earlier. */
export function monthsFromTo(from: string, to: string): number {
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

/** Every line that moved money in or out of the fund, oldest month first. */
export function fundEntries(data: BudgetData, fundId: string): FundEntry[] {
  const out: FundEntry[] = [];
  for (const key of Object.keys(data.months).sort()) {
    const m = data.months[key];
    for (const e of m.expenses) if (e.fund === fundId) out.push({ month: key, kind: 'setAside', item: e });
    for (const o of m.oneOffs) {
      if (o.fromFund === fundId) out.push({ month: key, kind: 'paid', item: o });
      else if (o.fund === fundId) out.push({ month: key, kind: 'extra', item: o });
    }
  }
  return out;
}

/** What's in the fund at the end of `month` (set-asides, extras and payments up to and including it). */
export function fundBalance(data: BudgetData, fund: SinkingFund, month: string): Cents {
  let total = fund.start <= month ? fund.opening : 0;
  for (const e of fundEntries(data, fund.id)) {
    if (e.month > month) continue;
    total += e.kind === 'paid' ? -e.item.amount : e.item.amount;
  }
  return total;
}

/**
 * The due month the fund is saving for in `month`. A repeating fund moves on to its next due
 * month once that month has passed or the cost has been paid from the fund in its round.
 */
export function currentDue(data: BudgetData, fund: SinkingFund, month: string): string {
  const step = STEP[fund.repeat];
  if (!step) return fund.due;
  const paidMonths = fundEntries(data, fund.id)
    .filter((e) => e.kind === 'paid')
    .map((e) => e.month);
  let due = fund.due;
  for (let guard = 0; guard < 600; guard++) {
    const roundStart = shift(due, -step);
    const paid = paidMonths.some((p) => p > roundStart && p <= due && p <= month);
    if (due < month || paid) due = shift(due, step);
    else break;
  }
  return due;
}

/** Months left to save in, counting `month` and the due month: at least 1. */
export function monthsToSave(month: string, due: string): number {
  return Math.max(1, monthsFromTo(month, due) + 1);
}

/** Monthly amount, rounded up to whole euros, to have `target` by `due` starting from `saved`. */
export function monthlyNeeded(target: Cents, saved: Cents, month: string, due: string): Cents {
  const left = Math.max(0, target - saved);
  if (!left) return 0;
  return Math.ceil(left / monthsToSave(month, due) / 100) * 100;
}

export type FundStatus = {
  due: string;
  monthsLeft: number;
  /** In the fund at the end of the month. */
  saved: Cents;
  /** This month's set-aside bill (0 if there is none). */
  setAside: Cents;
  /** What should be set aside each month from now to be ready in time. */
  needed: Cents;
  /** Short by this much a month (0 when on track). */
  short: Cents;
  pct: number;
  state: 'ready' | 'onTrack' | 'behind' | 'paid';
};

/** The set-aside bill for the fund in a month, if there is one. */
export const setAsideLine = (record: MonthRecord | undefined, fundId: string): LineItem | undefined =>
  record?.expenses.find((e) => e.fund === fundId);

export function fundStatus(data: BudgetData, fund: SinkingFund, month: string): FundStatus {
  const due = currentDue(data, fund, month);
  const line = setAsideLine(data.months[month], fund.id);
  const setAside = line?.amount ?? 0;
  const saved = fundBalance(data, fund, month);
  // Everything except this month's regular set-aside: what the month starts from.
  const base = saved - setAside;
  const needed = monthlyNeeded(fund.target, base, month, due);
  const pct = fund.target > 0 ? Math.max(0, Math.min(100, Math.round((saved / fund.target) * 100))) : 0;
  const short = Math.max(0, needed - setAside);
  const state: FundStatus['state'] = fund.closed ? 'paid' : saved >= fund.target ? 'ready' : short > 0 ? 'behind' : 'onTrack';
  return { due, monthsLeft: monthsToSave(month, due), saved, setAside, needed, short, pct, state };
}

/** A fund that still sets money aside each month. */
export const fundActive = (data: BudgetData, id: string | undefined): boolean =>
  !!id && (data.funds ?? []).some((f) => f.id === id && !f.closed);

/**
 * Bills to carry into a new month. Set-asides of funds that were deleted or are paid are
 * dropped; the others get the monthly amount the fund needs from that month on.
 */
export function carryFundLines(data: BudgetData, month: string, expenses: LineItem[]): LineItem[] {
  const out: LineItem[] = [];
  for (const e of expenses) {
    if (!e.fund) {
      out.push(e);
      continue;
    }
    const fund = (data.funds ?? []).find((f) => f.id === e.fund);
    if (!fund || fund.closed) continue;
    const before = fundBalance(data, fund, shift(month, -1));
    const amount = monthlyNeeded(fund.target, before, month, currentDue(data, fund, month));
    out.push({ ...e, amount });
  }
  return out;
}

/** Set-asides across all funds in a month. */
export const monthSetAside = (record: MonthRecord | undefined): Cents =>
  (record?.expenses ?? []).reduce((t, e) => t + (e.fund ? e.amount : 0), 0);

/** Templates offered when starting a fund. */
export const FUND_TEMPLATES: { name: string; category: string; repeat: FundRepeat; tax?: boolean; month?: number }[] = [
  { name: 'Car insurance', category: 'transport', repeat: 'yearly' },
  { name: 'IBI', category: 'home', repeat: 'yearly' },
  { name: 'Christmas', category: 'fun', repeat: 'yearly', month: 12 },
  { name: 'Holidays', category: 'fun', repeat: 'yearly', month: 8 },
  { name: 'ITV / car service', category: 'transport', repeat: 'yearly' },
  { name: 'Tax pot', category: 'work', repeat: 'quarterly', tax: true },
];

/** The next "YYYY-MM" after `month` that falls in calendar month `m` (1-12). */
export function nextMonthNumbered(month: string, m: number): string {
  const [y, mm] = month.split('-').map(Number);
  const year = m > mm ? y : y + 1;
  return `${year}-${String(m).padStart(2, '0')}`;
}
