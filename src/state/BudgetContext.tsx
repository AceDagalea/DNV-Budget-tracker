import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import {
  BudgetData,
  LineItem,
  ListKind,
  Prefs,
  addMonth,
  defaultPrefs,
  deleteMonth,
  emptyData,
  ensureMonth,
  monthKey,
  parseStored,
  storedIsReadable,
  removeItem,
  upsertItem,
} from '../lib/budget';
import { TaxSettings, defaultTaxSettings } from '../lib/tax/tracker';

// Data is stored on the device for now. Syncing between both phones comes in a later change;
// everything goes through this context so the storage can be swapped without touching screens.
const STORAGE_KEY = 'dnv-budget/v1';
/** Where saved data that couldn't be read is kept, so starting fresh never destroys it. */
const UNREADABLE_KEY = 'dnv-budget/v1.unreadable';

type BudgetContextValue = {
  ready: boolean;
  data: BudgetData;
  currentMonth: string;
  saveItem: (month: string, kind: ListKind, item: LineItem) => void;
  deleteItem: (month: string, kind: ListKind, id: string) => void;
  addMonth: (month: string, mode: 'copy' | 'empty') => void;
  deleteMonth: (month: string) => void;
  tax: TaxSettings;
  setTax: (update: Partial<TaxSettings>) => void;
  prefs: Prefs;
  setPrefs: (update: Partial<Prefs>) => void;
  /** Replace all data at once, e.g. to undo a change or finish onboarding. */
  replaceData: (next: BudgetData | ((d: BudgetData) => BudgetData)) => void;
  /** Delete everything and start again. */
  resetAll: () => void;
};

const BudgetContext = createContext<BudgetContextValue | null>(null);

export function BudgetProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<BudgetData>(emptyData);
  const [ready, setReady] = useState(false);
  const currentMonth = monthKey(new Date());
  const loaded = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then(async (raw) => {
        // If the saved data is damaged, keep a copy before the fresh start below overwrites it.
        if (!storedIsReadable(raw)) await AsyncStorage.setItem(UNREADABLE_KEY, raw ?? '').catch(() => {});
        const parsed = parseStored(raw);
        // People who used the app before onboarding existed already have data: don't onboard them again.
        const hasData = Object.values(parsed.months).some((m) => m.incomes.length || m.expenses.length || m.oneOffs.length);
        const prefs = parsed.prefs ?? { ...defaultPrefs(), onboarded: hasData };
        setData(ensureMonth({ ...parsed, prefs }, currentMonth));
      })
      .catch(() => setData(ensureMonth(emptyData(), currentMonth)))
      .finally(() => {
        loaded.current = true;
        setReady(true);
      });
  }, [currentMonth]);

  useEffect(() => {
    if (!loaded.current) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
  }, [data]);

  const saveItem = useCallback(
    (month: string, kind: ListKind, item: LineItem) => setData((d) => upsertItem(d, month, kind, item)),
    [],
  );
  const deleteItem = useCallback(
    (month: string, kind: ListKind, id: string) => setData((d) => removeItem(d, month, kind, id)),
    [],
  );

  const addMonthCb = useCallback(
    (month: string, mode: 'copy' | 'empty') => setData((d) => addMonth(d, month, mode)),
    [],
  );
  // The current month always exists, so deleting it just clears it back to a fresh copy.
  const deleteMonthCb = useCallback(
    (month: string) => setData((d) => ensureMonth(deleteMonth(d, month), currentMonth)),
    [currentMonth],
  );

  const tax = useMemo<TaxSettings>(
    () => ({ ...defaultTaxSettings(), ...((data.tax as Partial<TaxSettings>) ?? {}) }),
    [data.tax],
  );
  const setTax = useCallback(
    (update: Partial<TaxSettings>) =>
      setData((d) => ({ ...d, tax: { ...defaultTaxSettings(), ...((d.tax as Partial<TaxSettings>) ?? {}), ...update } })),
    [],
  );

  const prefs = useMemo<Prefs>(() => ({ ...defaultPrefs(), ...(data.prefs ?? {}) }), [data.prefs]);
  const setPrefs = useCallback(
    (update: Partial<Prefs>) => setData((d) => ({ ...d, prefs: { ...defaultPrefs(), ...(d.prefs ?? {}), ...update } })),
    [],
  );
  const replaceData = useCallback(
    (next: BudgetData | ((d: BudgetData) => BudgetData)) => setData((d) => (typeof next === 'function' ? next(d) : next)),
    [],
  );
  const resetAll = useCallback(() => setData(ensureMonth(emptyData(), currentMonth)), [currentMonth]);

  const value = useMemo(
    () => ({
      ready,
      data,
      currentMonth,
      saveItem,
      deleteItem,
      addMonth: addMonthCb,
      deleteMonth: deleteMonthCb,
      tax,
      setTax,
      prefs,
      setPrefs,
      replaceData,
      resetAll,
    }),
    [ready, data, currentMonth, saveItem, deleteItem, addMonthCb, deleteMonthCb, tax, setTax, prefs, setPrefs, replaceData, resetAll],
  );
  return <BudgetContext.Provider value={value}>{children}</BudgetContext.Provider>;
}

export function useBudget(): BudgetContextValue {
  const ctx = useContext(BudgetContext);
  if (!ctx) throw new Error('useBudget must be used inside BudgetProvider');
  return ctx;
}
