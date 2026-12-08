/**
 * Turns the app's data into small sync records and back.
 *
 * Sync works per record, not per file, so two people editing different things at the same
 * time both keep their change. Each record has a key "collection:id":
 *   month:2026-03               a month exists
 *   item:<month>/<id>           one income / fixed expense / one-off (with its list and position)
 *   tax:main                    the tax settings (one unit)
 *   prefs:shared                settings both partners share (how costs are split, partner on/off)
 *   <key>:<id>                  any other top-level list of objects with an `id` (invoices, clients, ...)
 *   <key>:main                  any other top-level value (one unit)
 * Settings that belong to one phone (appearance, colours, who "me" is, ...) never leave the device.
 */
import type { BudgetData, LineItem, ListKind, MonthRecord, Prefs } from '../budget';

export type RecordValue = Record<string, unknown>;
export type RecordMap = Map<string, RecordValue>;

const LISTS: ListKind[] = ['incomes', 'expenses', 'oneOffs'];
/** Prefs shared by everyone in the household. Everything else in prefs stays on the device. */
export const SHARED_PREFS = ['split', 'partner'] as const satisfies readonly (keyof Prefs)[];
const BUILT_IN = new Set(['version', 'months', 'prefs']);
/**
 * Lists whose entries are never changed or deleted once written: the Veri*factu billing
 * records (RD 1007/2023). The server enforces this too (supabase/migrations).
 */
export const APPEND_ONLY = new Set(['billingLog']);

export const recordKey = (collection: string, id: string) => `${collection}:${id}`;
export function splitKey(key: string): [string, string] {
  const i = key.indexOf(':');
  return [key.slice(0, i), key.slice(i + 1)];
}

const isIdList = (v: unknown): v is { id: string }[] =>
  Array.isArray(v) && v.every((x) => x && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string');

export function toRecords(data: BudgetData): RecordMap {
  const out: RecordMap = new Map();
  for (const m of Object.values(data.months)) {
    out.set(recordKey('month', m.month), { month: m.month });
    for (const kind of LISTS)
      // Keyed by month too: ids only have to be unique within a month.
      m[kind].forEach((item, pos) => out.set(recordKey('item', `${m.month}/${item.id}`), { ...item, month: m.month, kind, pos }));
  }
  if (data.prefs) {
    const shared: RecordValue = {};
    for (const k of SHARED_PREFS) if (data.prefs[k] !== undefined) shared[k] = data.prefs[k];
    if (Object.keys(shared).length) out.set(recordKey('prefs', 'shared'), shared);
  }
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (BUILT_IN.has(key) || value === undefined) continue;
    if (isIdList(value) && value.length > 0) value.forEach((x, pos) => out.set(recordKey(key, x.id), { ...x, pos }));
    else if (isIdList(value)) continue; // empty list: nothing to sync
    else out.set(recordKey(key, 'main'), { value });
  }
  return out;
}

const byPos = (a: RecordValue, b: RecordValue) =>
  (Number(a.pos) || 0) - (Number(b.pos) || 0) || String(a.id).localeCompare(String(b.id));

/**
 * Build app data from records. Device-only prefs come from `local`, which is the data on
 * this device before the merge.
 */
export function fromRecords(records: RecordMap, local: BudgetData): BudgetData {
  const months: Record<string, MonthRecord> = {};
  const lists = new Map<string, RecordValue[]>();
  const items: RecordValue[] = [];
  let sharedPrefs: RecordValue | undefined;
  const extra: Record<string, unknown> = {};

  for (const [key, value] of records) {
    const [collection, id] = splitKey(key);
    if (collection === 'month') months[id] = { month: id, incomes: [], expenses: [], oneOffs: [] };
    else if (collection === 'item') items.push(value);
    else if (collection === 'prefs') sharedPrefs = value;
    else if (id === 'main' && 'value' in value) extra[collection] = value.value;
    else lists.set(collection, [...(lists.get(collection) ?? []), value]);
  }

  items.sort(byPos);
  for (const r of items) {
    const { month, kind, pos: _pos, ...item } = r as RecordValue & { month: string; kind: ListKind };
    if (!LISTS.includes(kind)) continue;
    // An item whose month was deleted on another device goes with it.
    months[month]?.[kind].push(item as LineItem);
  }
  for (const [collection, values] of lists) extra[collection] = values.sort(byPos).map(({ pos: _pos, ...rest }) => rest);

  const prefs = local.prefs ? { ...local.prefs } : undefined;
  if (prefs) for (const k of SHARED_PREFS) delete prefs[k];
  const mergedPrefs = prefs || sharedPrefs ? ({ ...(prefs ?? {}), ...(sharedPrefs ?? {}) } as Prefs) : undefined;

  const out: BudgetData = { version: 1, months, ...extra };
  if (mergedPrefs) out.prefs = mergedPrefs;
  return out;
}

/** Stable JSON text (sorted keys), so "did this record change?" doesn't depend on key order. */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.keys(value as object)
      .filter((k) => (value as RecordValue)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson((value as RecordValue)[k])}`)
      .join(',')}}`;
  return JSON.stringify(value);
}
