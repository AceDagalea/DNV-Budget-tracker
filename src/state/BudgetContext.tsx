import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import {
  BudgetData,
  LineItem,
  ListKind,
  addMonth,
  deleteMonth,
  emptyData,
  ensureMonth,
  monthKey,
  parseStored,
  removeItem,
  upsertItem,
} from '../lib/budget';
import { TaxSettings, defaultTaxSettings } from '../lib/tax/tracker';

// Data is stored on the device for now. Syncing between both phones comes in a later change;
// everything goes through this context so the storage can be swapped without touching screens.
const STORAGE_KEY = 'dnv-budget/v1';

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
};

const BudgetContext = createContext<BudgetContextValue | null>(null);

export function BudgetProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<BudgetData>(emptyData);
  const [ready, setReady] = useState(false);
  const currentMonth = monthKey(new Date());
  const loaded = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => setData(ensureMonth(parseStored(raw), currentMonth)))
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
    }),
    [ready, data, currentMonth, saveItem, deleteItem, addMonthCb, deleteMonthCb, tax, setTax],
  );
  return <BudgetContext.Provider value={value}>{children}</BudgetContext.Provider>;
}

export function useBudget(): BudgetContextValue {
  const ctx = useContext(BudgetContext);
  if (!ctx) throw new Error('useBudget must be used inside BudgetProvider');
  return ctx;
}
