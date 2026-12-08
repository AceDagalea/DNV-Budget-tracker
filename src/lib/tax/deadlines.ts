/**
 * Quarterly filing calendar for autónomos: Modelo 130 and 303 share the same windows
 * (Orden HAC/3625/2003 and AEAT calendar): 1–20 April, 1–20 July, 1–20 October, 1–30 January.
 * When the last day falls on a Saturday, Sunday or national holiday it moves to the next working day.
 * Paying by direct debit (domiciliación) must be set up earlier: by the 15th (25 January for Q4).
 * Modelo 390 (annual IVA summary) is due 1–30 January with the Q4 303.
 */
import type { Quarter } from './modelo130';

export type Deadline = {
  year: number;
  quarter: Quarter;
  /** First day to file, "YYYY-MM-DD". */
  opens: string;
  /** Last day to file, after moving off weekends and national holidays. */
  closes: string;
  /** Last day to file with direct debit. */
  directDebitBy: string;
  forms: string[];
};

const iso = (d: Date) =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;

/** National holidays that can land on a deadline day: 1 and 6 January (others don't fall on the 15th–30th used here). */
const HOLIDAYS_MMDD = ['01-01', '01-06'];

export function nextWorkingDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6 || HOLIDAYS_MMDD.includes(iso(d).slice(5))) d.setUTCDate(d.getUTCDate() + 1);
  return iso(d);
}

export function deadlineFor(year: number, quarter: Quarter, opts: { ivaForms?: boolean; irpfForm?: boolean } = {}): Deadline {
  const fileYear = quarter === 4 ? year + 1 : year;
  const month = { 1: '04', 2: '07', 3: '10', 4: '01' }[quarter];
  const lastDay = quarter === 4 ? '30' : '20';
  const ddDay = quarter === 4 ? '25' : '15';
  const forms: string[] = [];
  if (opts.irpfForm !== false) forms.push('130');
  if (opts.ivaForms !== false) forms.push('303');
  if (quarter === 4 && opts.ivaForms !== false) forms.push('390');
  return {
    year,
    quarter,
    opens: `${fileYear}-${month}-01`,
    closes: nextWorkingDay(`${fileYear}-${month}-${lastDay}`),
    directDebitBy: nextWorkingDay(`${fileYear}-${month}-${ddDay}`),
    forms,
  };
}

/** The next deadlines on or after `today` ("YYYY-MM-DD"), soonest first. */
export function upcomingDeadlines(today: string, count = 4, opts?: { ivaForms?: boolean; irpfForm?: boolean }): Deadline[] {
  const y = Number(today.slice(0, 4));
  const out: Deadline[] = [];
  for (let year = y - 1; year <= y + 2 && out.length < count; year++)
    for (let q = 1 as Quarter; q <= 4 && out.length < count; q = (q + 1) as Quarter) {
      const d = deadlineFor(year, q, opts);
      if (d.closes >= today) out.push(d);
    }
  return out;
}

/** Days from `from` to `to` (both "YYYY-MM-DD"). */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

/**
 * Reminder moments for a deadline: `daysBefore` days before it closes, at `hour` local time,
 * skipping any already past. Returned as local "YYYY-MM-DD" with the hour.
 */
export function reminderDays(d: Deadline, daysBefore: number[], today: string): string[] {
  return daysBefore
    .map((n) => {
      const t = new Date(`${d.closes}T00:00:00Z`);
      t.setUTCDate(t.getUTCDate() - n);
      return iso(t);
    })
    .filter((day) => day >= today);
}
