import { BudgetData, ensureMonth, parseStored, perPerson, summarize } from '../budget';
import { SinkingFund, nextMonthNumbered, currentDue, fundBalance, fundEntries, fundStatus, monthlyNeeded, monthsToSave } from '../funds';
import { fromRecords, toRecords } from '../sync/records';

const fund = (over: Partial<SinkingFund> = {}): SinkingFund => ({
  id: 'car',
  name: 'Car insurance',
  target: 60000,
  due: '2027-06',
  repeat: 'yearly',
  opening: 25000,
  start: '2026-12',
  category: 'transport',
  createdAt: '2026-12-10T00:00:00Z',
  updatedAt: '2026-12-10T00:00:00Z',
  ...over,
});

const data = (f: SinkingFund = fund()): BudgetData => ({
  version: 1,
  funds: [f],
  months: {
    '2026-12': {
      month: '2026-12',
      incomes: [{ id: 'i', name: 'Ian', amount: 300000 }],
      expenses: [
        { id: 'rent', name: 'Rent', amount: 95000 },
        { id: 'sa', name: 'Car insurance', amount: 5000, fund: f.id },
      ],
      oneOffs: [],
    },
  },
});

describe('sinking funds', () => {
  it('works out the monthly amount, counting this month and the due month', () => {
    expect(monthsToSave('2026-12', '2027-06')).toBe(7);
    // 600 € - 250 € saved = 350 € over 7 months
    expect(monthlyNeeded(60000, 25000, '2026-12', '2027-06')).toBe(5000);
    // Rounded up to whole euros so it's ready in time
    expect(monthlyNeeded(60000, 0, '2026-12', '2027-06')).toBe(8600);
    // Overdue or due now: everything left this month
    expect(monthlyNeeded(60000, 10000, '2027-08', '2027-06')).toBe(50000);
    expect(monthlyNeeded(60000, 60000, '2026-12', '2027-06')).toBe(0);
  });

  it('counts the set-aside as a bill, so the month is honest', () => {
    const s = summarize(data().months['2026-12']);
    expect(s.expenses).toBe(100000);
    expect(s.leftover).toBe(200000);
  });

  it('adds up the opening amount and set-asides into the balance', () => {
    const d = data();
    expect(fundBalance(d, fund(), '2026-11')).toBe(0);
    expect(fundBalance(d, fund(), '2026-12')).toBe(30000);
    expect(fundStatus(d, fund(), '2026-12')).toMatchObject({ saved: 30000, setAside: 5000, needed: 5000, short: 0, state: 'onTrack', pct: 50 });
  });

  it('carries the set-aside into new months and recalculates it from what is saved', () => {
    let d = data();
    d = ensureMonth(d, '2027-01');
    const line = d.months['2027-01'].expenses.find((e) => e.fund === 'car')!;
    expect(line.amount).toBe(5000); // 300 € left over 6 months
    expect(line.id).not.toBe('sa');
    expect(fundBalance(d, fund(), '2027-01')).toBe(35000);
  });

  it('shows a fund as behind when the set-aside is too small, and ready once the money is there', () => {
    const d = data();
    d.months['2026-12'].expenses[1].amount = 3000;
    expect(fundStatus(d, fund(), '2026-12')).toMatchObject({ needed: 5000, short: 2000, state: 'behind' });
    const full = data(fund({ opening: 60000 }));
    expect(fundStatus(full, fund({ opening: 60000 }), '2026-12').state).toBe('ready');
  });

  it('pays from the fund without counting against the month', () => {
    const d = data();
    d.months['2026-12'].oneOffs.push({ id: 'p', name: 'Car insurance', amount: 20000, date: '2026-12-15', fromFund: 'car' });
    const s = summarize(d.months['2026-12']);
    expect(s.oneOff).toBe(0);
    expect(s.leftover).toBe(200000);
    expect(perPerson(d.months['2026-12']).people[0].left).toBe(200000);
    expect(fundBalance(d, fund(), '2026-12')).toBe(10000);
    expect(fundEntries(d, 'car').map((e) => e.kind)).toEqual(['setAside', 'paid']);
  });

  it('puts extra money in as spending that counts against the month', () => {
    const d = data();
    d.months['2026-12'].oneOffs.push({ id: 'x', name: 'Car insurance', amount: 10000, date: '2026-12-02', fund: 'car' });
    expect(summarize(d.months['2026-12']).oneOff).toBe(10000);
    expect(fundBalance(d, fund(), '2026-12')).toBe(40000);
  });

  it('moves a repeating fund on to the next round once paid or past due', () => {
    const f = fund({ due: '2026-12' });
    const d = data(f);
    expect(currentDue(d, f, '2026-12')).toBe('2026-12');
    expect(currentDue(d, f, '2027-01')).toBe('2027-12');
    d.months['2026-12'].oneOffs.push({ id: 'p', name: 'Car insurance', amount: 30000, fromFund: 'car' });
    expect(currentDue(d, f, '2026-12')).toBe('2027-12');
    const q = fund({ due: '2027-01', repeat: 'quarterly' });
    expect(currentDue(data(q), q, '2027-02')).toBe('2027-04');
    const once = fund({ due: '2026-10', repeat: 'once' });
    expect(currentDue(data(once), once, '2027-02')).toBe('2026-10');
  });

  it('stops setting money aside for a fund that is paid or deleted', () => {
    const closed = fund({ closed: true });
    expect(ensureMonth(data(closed), '2027-01').months['2027-01'].expenses.map((e) => e.id)).toEqual([expect.any(String)]);
    const gone = { ...data(), funds: [] };
    expect(ensureMonth(gone, '2027-01').months['2027-01'].expenses).toHaveLength(1);
  });

  it('picks the next December or August for templates', () => {
    expect(nextMonthNumbered('2026-12', 12)).toBe('2027-12');
    expect(nextMonthNumbered('2026-11', 12)).toBe('2026-12');
    expect(nextMonthNumbered('2026-12', 8)).toBe('2027-08');
  });

  it('keeps funds when saving, loading and syncing', () => {
    const d = data();
    expect(parseStored(JSON.stringify(d)).funds).toHaveLength(1);
    const back = fromRecords(toRecords(d), { version: 1, months: {} });
    expect(back.funds).toEqual(d.funds);
    expect(back.months['2026-12'].expenses.find((e) => e.fund === 'car')?.amount).toBe(5000);
  });
});
