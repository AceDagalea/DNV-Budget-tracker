/**
 * Offline-first sync of records between this device and the household's cloud copy.
 *
 * - Every local change becomes a pending record with a timestamp. Changes are kept while
 *   offline and pushed when the network is back.
 * - The server keeps one row per record and an increasing revision number. A device asks
 *   for everything after the last revision it saw.
 * - Conflicts are settled per record: the later change wins (timestamp, then device id).
 *   The server applies the same rule, so all devices end up with the same data.
 * - Records are encrypted before they leave the device (see ./crypto).
 */
import type { BudgetData } from '../budget';
import { openJson, recordAad, sealJson } from './crypto';
import { APPEND_ONLY, RecordValue, fromRecords, recordKey, splitKey, stableJson, toRecords } from './records';

/** A row as the server stores it. `payload` is ciphertext; null for a deleted record. */
export type RemoteRow = {
  collection: string;
  id: string;
  rev: number;
  client_ts: number;
  device: string;
  deleted: boolean;
  payload: string | null;
};
export type PushRow = Omit<RemoteRow, 'rev'>;

export interface SyncTransport {
  /** Rows with rev > since, oldest first, at most `limit`. */
  pull(household: string, since: number, limit: number): Promise<RemoteRow[]>;
  /** Upsert rows; the server keeps whichever change is later. */
  push(household: string, rows: PushRow[]): Promise<void>;
}

/** Remote changes to apply: record key -> value, or null for deleted. */
export type Changes = Map<string, RecordValue | null>;

type Pending = { value: RecordValue | null; ts: number };

/** What the engine keeps between app launches (stored on the device). */
export type SyncState = {
  household: string;
  device: string;
  lastRev: number;
  /** Highest timestamp seen, so this device's clock never goes backwards relative to others. */
  clock: number;
  /** Stable JSON of each record as last seen locally. */
  known: Record<string, string>;
  pending: Record<string, Pending>;
};

export const newSyncState = (household: string, device: string): SyncState => ({
  household,
  device,
  lastRev: 0,
  clock: 0,
  known: {},
  pending: {},
});

const PAGE = 500;
const PUSH_BATCH = 200;

const later = (a: { ts: number; device: string }, b: { ts: number; device: string }) =>
  a.ts > b.ts || (a.ts === b.ts && a.device > b.device);

export class SyncEngine {
  constructor(
    public state: SyncState,
    private key: Uint8Array,
    private transport: SyncTransport,
    private now: () => number = Date.now,
  ) {}

  private tick(): number {
    this.state.clock = Math.max(this.now(), this.state.clock + 1);
    return this.state.clock;
  }

  get pendingCount() {
    return Object.keys(this.state.pending).length;
  }

  /** Record what changed on this device since the last call. Cheap enough to call on every save. */
  noteLocal(data: BudgetData): number {
    const records = toRecords(data);
    const seen = new Set<string>();
    let changed = 0;
    for (const [key, value] of records) {
      seen.add(key);
      const text = stableJson(value);
      if (this.state.known[key] === text) continue;
      if (key in this.state.known && APPEND_ONLY.has(splitKey(key)[0])) continue;
      this.state.known[key] = text;
      this.state.pending[key] = { value, ts: this.tick() };
      changed++;
    }
    for (const key of Object.keys(this.state.known)) {
      if (seen.has(key) || APPEND_ONLY.has(splitKey(key)[0])) continue;
      delete this.state.known[key];
      this.state.pending[key] = { value: null, ts: this.tick() };
      changed++;
    }
    return changed;
  }

  /** Send pending changes. */
  async push(): Promise<number> {
    const entries = Object.entries(this.state.pending);
    const { household, device } = this.state;
    for (let i = 0; i < entries.length; i += PUSH_BATCH) {
      const batch = entries.slice(i, i + PUSH_BATCH);
      const rows: PushRow[] = batch.map(([key, p]) => {
        const [collection, id] = splitKey(key);
        return {
          collection,
          id,
          client_ts: p.ts,
          device,
          deleted: p.value === null,
          payload: p.value === null ? null : sealJson(this.key, p.value, recordAad(household, collection, id)),
        };
      });
      await this.transport.push(household, rows);
      // Only clear what wasn't changed again while the request was in flight.
      for (const [key, p] of batch) if (this.state.pending[key]?.ts === p.ts) delete this.state.pending[key];
    }
    return entries.length;
  }

  /**
   * Fetch changes from the server. Returns the changes to apply on this device
   * (key -> new value, or null when deleted). Changes this device made later are left out.
   */
  async pull(): Promise<Changes> {
    const { household } = this.state;
    const changes: Changes = new Map();
    for (;;) {
      const rows = await this.transport.pull(household, this.state.lastRev, PAGE);
      for (const row of rows) {
        this.state.lastRev = Math.max(this.state.lastRev, row.rev);
        this.state.clock = Math.max(this.state.clock, row.client_ts);
        const key = recordKey(row.collection, row.id);
        const mine = this.state.pending[key];
        if (mine && !later({ ts: row.client_ts, device: row.device }, { ts: mine.ts, device: this.state.device })) continue;
        if (row.deleted || row.payload === null) {
          delete this.state.pending[key];
          if (key in this.state.known) changes.set(key, null);
          delete this.state.known[key];
          continue;
        }
        let value: RecordValue;
        try {
          value = openJson<RecordValue>(this.key, row.payload, recordAad(household, row.collection, row.id));
        } catch {
          // Can't be decrypted with our key (damaged or tampered). Never apply it.
          continue;
        }
        delete this.state.pending[key];
        const text = stableJson(value);
        if (this.state.known[key] === text) continue;
        this.state.known[key] = text;
        changes.set(key, value);
      }
      if (rows.length < PAGE) break;
    }
    return changes;
  }

  /** Pull, merge, then push what's still pending. */
  async run(local: BudgetData): Promise<BudgetData | null> {
    this.noteLocal(local);
    const changes = await this.pull();
    const merged = changes.size ? applyRemote(local, local, changes) : null;
    if (merged) this.noteLocal(merged);
    await this.push();
    return merged;
  }
}

/**
 * Apply remote changes to `current`, the data on screen right now. `snapshot` is the data the
 * sync started from: anything the person edited since then is newer, so it is kept.
 */
export function applyRemote(current: BudgetData, snapshot: BudgetData, changes: Changes): BudgetData {
  const records = toRecords(current);
  const before = snapshot === current ? records : toRecords(snapshot);
  for (const [key, value] of changes) {
    if (before !== records && stableJson(records.get(key) ?? null) !== stableJson(before.get(key) ?? null)) continue;
    if (value === null) records.delete(key);
    else records.set(key, value);
  }
  return fromRecords(records, current);
}
