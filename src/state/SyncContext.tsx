/**
 * Keeps this device's data in sync with the household's encrypted cloud copy.
 * Sync runs a moment after each change, when the app comes back to the foreground,
 * and every 30 seconds while it is open. Nothing here blocks the app: it works the same offline.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AppState } from 'react-native';

import { BudgetData, defaultPrefs, emptyData, ensureMonth } from '../lib/budget';
import { SyncAccount, SyncStatus } from '../lib/sync/account';
import { applyRemote } from '../lib/sync/engine';
import { friendlyError } from '../lib/sync/supabase';
import { useBudget } from './BudgetContext';

type SyncContextValue = {
  status: SyncStatus;
  syncing: boolean;
  lastSynced: Date | null;
  error: string | null;
  pending: number;
  account: SyncAccount;
  /** Re-read the account's state after a sign-in step. */
  refresh: () => void;
  syncNow: () => Promise<void>;
  /** Start using the cloud copy on this device. 'replace' drops this device's data first; 'merge' keeps both. */
  start: (mode: 'merge' | 'replace') => Promise<void>;
};

const SyncContext = createContext<SyncContextValue | null>(null);
const DEBOUNCE_MS = 1500;
const INTERVAL_MS = 30_000;

let shared: SyncAccount | null = null;
const getAccount = () => (shared ??= new SyncAccount());

export function SyncProvider({ children }: { children: ReactNode }) {
  const { data, ready, replaceData, currentMonth } = useBudget();
  const account = getAccount();
  const [status, setStatus] = useState<SyncStatus>(account.status);
  const [syncing, setSyncing] = useState(false);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const dataRef = useRef<BudgetData>(data);
  dataRef.current = data;
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);

  useEffect(() => {
    account
      .restore()
      .then(setStatus)
      .catch(() => setStatus({ ...account.status }));
  }, [account]);

  const cycle = useCallback(async () => {
    if (!account.engine) return;
    setSyncing(true);
    try {
      const snapshot = dataRef.current;
      account.noteLocal(snapshot);
      const changes = await account.pull();
      if (changes.size) replaceData((d) => ensureMonth(applyRemote(d, snapshot, changes), currentMonth));
      await account.push();
      setLastSynced(new Date());
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
      if (!account.client?.session) setStatus({ kind: 'signedOut' });
    } finally {
      setPending(account.engine?.pendingCount ?? 0);
      setSyncing(false);
    }
  }, [account, replaceData, currentMonth]);

  /** Run one sync; if asked again while running, run once more afterwards. */
  const syncNow = useCallback(async () => {
    if (running.current) {
      again.current = true;
      return running.current;
    }
    running.current = (async () => {
      do {
        again.current = false;
        await cycle();
      } while (again.current);
    })().finally(() => (running.current = null));
    return running.current;
  }, [cycle]);

  const isReady = status.kind === 'ready' && ready;

  // A moment after each change.
  useEffect(() => {
    if (!isReady) return;
    const t = setTimeout(syncNow, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [data, isReady, syncNow]);

  // Every 30 s, and when the app comes back to the foreground.
  useEffect(() => {
    if (!isReady) return;
    const timer = setInterval(() => AppState.currentState === 'active' && syncNow(), INTERVAL_MS);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && syncNow());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [isReady, syncNow]);

  const refresh = useCallback(() => setStatus({ ...account.status } as SyncStatus), [account]);

  const start = useCallback(
    async (mode: 'merge' | 'replace') => {
      if (mode === 'replace') {
        // Keep this device's own settings (colours, appearance, who "me" is); take everything else from the cloud.
        const prefs = dataRef.current.prefs;
        const fresh: BudgetData = { ...emptyData(), ...(prefs ? { prefs } : {}) };
        // Nothing local is recorded, so the empty start isn't sent as deletions.
        const changes = await account.pull();
        let next = ensureMonth(applyRemote(fresh, fresh, changes), currentMonth);
        // A budget that already has data doesn't need the first-run setup on this device.
        if (changes.size) next = { ...next, prefs: { ...defaultPrefs(), ...(next.prefs ?? {}), onboarded: true } };
        replaceData(next);
        dataRef.current = next;
      }
      refresh();
      await syncNow();
    },
    [account, currentMonth, replaceData, refresh, syncNow],
  );

  const value = useMemo(
    () => ({ status, syncing, lastSynced, error, pending, account, refresh, syncNow, start }),
    [status, syncing, lastSynced, error, pending, account, refresh, syncNow, start],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (!ctx) throw new Error('useSync must be used inside SyncProvider');
  return ctx;
}
