/**
 * Pure updates for the lists kept at the top of BudgetData (clients, invoices, goals, funds).
 * Each list holds objects with a stable `id`, so sync can merge them item by item.
 */
import type { BudgetData } from '../lib/budget';

type ListKey = 'clients' | 'invoices' | 'goals' | 'funds';
type Item<K extends ListKey> = NonNullable<BudgetData[K]>[number];

export function upsert<K extends ListKey>(d: BudgetData, key: K, item: Item<K>): BudgetData {
  const list = (d[key] ?? []) as Item<K>[];
  const exists = list.some((x) => x.id === item.id);
  return { ...d, [key]: exists ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item] };
}

export function remove<K extends ListKey>(d: BudgetData, key: K, id: string): BudgetData {
  return { ...d, [key]: ((d[key] ?? []) as Item<K>[]).filter((x) => x.id !== id) };
}
