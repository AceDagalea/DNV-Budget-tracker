import { randomBytes as nodeRandom } from 'crypto';

import { BudgetData, LineItem, addMonth, emptyData, ensureMonth, removeItem, upsertItem } from '../../budget';
import { newDataKey, setRandom } from '../crypto';
import { SyncEngine, applyRemote, newSyncState } from '../engine';
import { MemoryServer } from '../memoryTransport';
import { fromRecords, toRecords } from '../records';

setRandom((n) => new Uint8Array(nodeRandom(n)));

const item = (id: string, name: string, amount: number, extra: Partial<LineItem> = {}): LineItem => ({ id, name, amount, ...extra });

function setup() {
  const server = new MemoryServer();
  const key = newDataKey();
  let t = 1000;
  const clock = () => t++;
  const device = (name: string) => new SyncEngine(newSyncState('h1', name), key, server.transport(), clock);
  return { server, key, device };
}

function base(): BudgetData {
  let d = ensureMonth(emptyData(), '2026-11');
  d = upsertItem(d, '2026-11', 'incomes', item('inc1', 'Ian', 300000));
  d = upsertItem(d, '2026-11', 'expenses', item('rent', 'Rent', 90000));
  return d;
}

describe('records', () => {
  it('round-trips app data, keeping device-only prefs local', () => {
    const d: BudgetData = {
      ...base(),
      prefs: { appearance: 'dark', split: 'equal', onboarded: true, theme: 'bandera', me: 'Ian' },
      tax: { method: 'simplificada' },
    };
    const records = toRecords(d);
    expect(records.has('prefs:shared')).toBe(true);
    expect(JSON.stringify(records.get('prefs:shared'))).not.toContain('bandera');
    const other = { ...emptyData(), prefs: { appearance: 'light' as const, split: 'income' as const, onboarded: true, theme: 'azulejo' } };
    const merged = fromRecords(records, other);
    expect(merged.months).toEqual(d.months);
    expect(merged.tax).toEqual(d.tax);
    expect(merged.prefs).toMatchObject({ appearance: 'light', theme: 'azulejo', split: 'equal' });
  });

  it('keeps items apart when two months use the same item id', () => {
    let d = base();
    d = ensureMonth(d, '2026-12');
    d = { ...d, months: { ...d.months, '2026-12': { ...d.months['2026-12'], expenses: [item('rent', 'Rent', 95000)] } } };
    const back = fromRecords(toRecords(d), d);
    expect(back.months['2026-11'].expenses[0].amount).toBe(90000);
    expect(back.months['2026-12'].expenses[0].amount).toBe(95000);
  });

  it('syncs new top-level lists item by item (invoices, clients...)', () => {
    const d = { ...base(), invoices: [{ id: 'a', n: 1 }, { id: 'b', n: 2 }] } as unknown as BudgetData;
    const r = toRecords(d);
    expect(r.has('invoices:a') && r.has('invoices:b')).toBe(true);
    expect((fromRecords(r, emptyData()) as unknown as { invoices: unknown }).invoices).toEqual([{ id: 'a', n: 1 }, { id: 'b', n: 2 }]);
  });
});

describe('sync engine', () => {
  it('copies data to a new device and never sends plain text', async () => {
    const { server, device } = setup();
    const a = device('A');
    await a.run(base());
    for (const row of server.rows.values()) expect(row.payload ?? '').not.toContain('Rent');
    const b = device('B');
    const got = await b.run(emptyData());
    expect(got!.months['2026-11'].expenses.map((e) => e.name)).toEqual(['Rent']);
  });

  it('keeps both people’s changes to different items made at the same time', async () => {
    const { device } = setup();
    const a = device('A');
    const b = device('B');
    let da = base();
    await a.run(da);
    let db = (await b.run(emptyData()))!;

    da = upsertItem(da, '2026-11', 'oneOffs', item('fuel', 'Fuel', 6000));
    db = upsertItem(db, '2026-11', 'expenses', { ...db.months['2026-11'].expenses[0], amount: 95000 });
    da = (await a.run(da)) ?? da;
    db = (await b.run(db)) ?? db;
    da = (await a.run(da)) ?? da;

    for (const d of [da, db]) {
      expect(d.months['2026-11'].oneOffs.map((i) => i.name)).toEqual(['Fuel']);
      expect(d.months['2026-11'].expenses[0].amount).toBe(95000);
    }
  });

  it('settles an edit of the same item by the later change, on every device', async () => {
    const { device } = setup();
    const a = device('A');
    const b = device('B');
    let da = base();
    await a.run(da);
    let db = (await b.run(emptyData()))!;
    da = upsertItem(da, '2026-11', 'expenses', item('rent', 'Rent', 91000));
    db = upsertItem(db, '2026-11', 'expenses', item('rent', 'Rent', 92000)); // later
    a.noteLocal(da);
    b.noteLocal(db);
    await a.push();
    await b.push();
    da = (await a.run(da)) ?? da;
    db = (await b.run(db)) ?? db;
    expect(da.months['2026-11'].expenses[0].amount).toBe(92000);
    expect(db.months['2026-11'].expenses[0].amount).toBe(92000);
  });

  it('syncs deletions, and keeps changes made offline until the network is back', async () => {
    const { server, device } = setup();
    const a = device('A');
    const b = device('B');
    let da = base();
    await a.run(da);
    let db = (await b.run(emptyData()))!;
    server.offline = true;
    da = removeItem(da, '2026-11', 'expenses', 'rent');
    await expect(a.run(da)).rejects.toThrow('offline');
    expect(a.pendingCount).toBe(1);
    server.offline = false;
    await a.run(da);
    db = (await b.run(db)) ?? db;
    expect(db.months['2026-11'].expenses).toEqual([]);
  });

  it('two devices opening a new month make the same copies, not duplicates', async () => {
    const { device } = setup();
    const a = device('A');
    const b = device('B');
    let da = base();
    await a.run(da);
    let db = (await b.run(emptyData()))!;
    da = addMonth(da, '2026-12', 'copy');
    db = addMonth(db, '2026-12', 'copy');
    da = (await a.run(da)) ?? da;
    db = (await b.run(db)) ?? db;
    da = (await a.run(da)) ?? da;
    expect(db.months['2026-12'].expenses).toHaveLength(1);
    expect(da.months['2026-12'].expenses).toHaveLength(1);
  });

  it('never changes or deletes a Veri*factu billing record once synced', async () => {
    const { device } = setup();
    const a = device('A');
    const b = device('B');
    const rec = { id: 'r1', hash: 'abc', previousHash: '' };
    let da = { ...base(), billingLog: [rec] } as unknown as BudgetData;
    await a.run(da);
    let db = (await b.run(emptyData()))!;
    da = { ...da, billingLog: [{ ...rec, hash: 'tampered' }] } as unknown as BudgetData;
    await a.run(da);
    await a.run({ ...da, billingLog: [] } as unknown as BudgetData);
    db = (await b.run(db)) ?? db;
    expect((db as unknown as { billingLog: unknown[] }).billingLog).toEqual([rec]);
  });

  it('ignores records encrypted with another key', async () => {
    const { server, device } = setup();
    await device('A').run(base());
    const stranger = new SyncEngine(newSyncState('h1', 'X'), newDataKey(), server.transport());
    expect(await stranger.run(emptyData())).toBeNull();
  });

  it('keeps an edit made on screen while a sync was running', async () => {
    const { device } = setup();
    const a = device('A');
    const b = device('B');
    let da = base();
    await a.run(da);
    let db = (await b.run(emptyData()))!;
    da = upsertItem(da, '2026-11', 'expenses', item('rent', 'Rent', 99000));
    da = upsertItem(da, '2026-11', 'incomes', item('inc1', 'Ian', 310000));
    await a.run(da);
    // B starts a sync from db, and while it runs the person edits the rent on B.
    b.noteLocal(db);
    const snapshot = db;
    const changes = await b.pull();
    const onScreen = upsertItem(db, '2026-11', 'expenses', item('rent', 'Rent', 50000));
    db = applyRemote(onScreen, snapshot, changes);
    expect(db.months['2026-11'].expenses[0].amount).toBe(50000); // their edit stays
    expect(db.months['2026-11'].incomes[0].amount).toBe(310000); // the other change arrives
    await b.run(db);
    da = (await a.run(da)) ?? da;
    expect(da.months['2026-11'].expenses[0].amount).toBe(50000);
  });
});
