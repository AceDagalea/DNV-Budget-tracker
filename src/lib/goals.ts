/**
 * Savings goals: a target amount, optionally by a date, filled by what's set aside for it.
 * Stored in BudgetData.goals as an array of objects with stable ids (sync-friendly).
 */
import type { Cents } from './money';

export type Goal = {
  id: string;
  name: string;
  target: Cents;
  /** Money put towards it so far. */
  saved: Cents;
  /** Optional target month, "YYYY-MM". */
  by?: string;
  /** Emoji-free icon id from ui/Icon. */
  icon?: string;
  createdAt: string;
  updatedAt: string;
};

export type GoalProgress = {
  pct: number;
  left: Cents;
  /** Months from `month` until the goal's month, at least 1 (undefined without a date). */
  monthsLeft?: number;
  /** Needed each month to reach it on time. */
  perMonth?: Cents;
  done: boolean;
};

export function monthsBetween(from: string, to: string): number {
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

export function goalProgress(g: Goal, month: string): GoalProgress {
  const left = Math.max(0, g.target - g.saved);
  const pct = g.target > 0 ? Math.min(100, Math.round((g.saved / g.target) * 100)) : 0;
  const out: GoalProgress = { pct, left, done: left === 0 && g.target > 0 };
  if (g.by) {
    const m = Math.max(1, monthsBetween(month, g.by) + 1);
    out.monthsLeft = m;
    out.perMonth = Math.ceil(left / m);
  }
  return out;
}
