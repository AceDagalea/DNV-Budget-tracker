import { MonthRecord, billCost, budgetProgress, ensureMonth, looseSpending, perPerson, summarize } from '../budget';
import { fromRecords, toRecords } from '../sync/records';

const month = (): MonthRecord => ({
  month: '2026-12',
  incomes: [
    { id: 'i1', name: 'Ian', amount: 300000 },
    { id: 'i2', name: 'Jeanara', amount: 100000 },
  ],
  expenses: [
    { id: 'rent', name: 'Rent', amount: 95000 },
    { id: 'groc', name: 'Groceries', amount: 40000, tracked: true, category: 'food' },
  ],
  oneOffs: [
    {
      id: 'r1',
      name: 'Groceries · Mercadona',
      amount: 4835,
      date: '2026-12-06',
      budget: 'groc',
      receipt: {
        shop: 'Mercadona',
        lines: [
          { name: 'Leche', amount: 594 },
          { name: 'Pan', amount: 4241 },
        ],
      },
    },
    { id: 'r2', name: 'Lidl', amount: 9610, date: '2026-12-03', budget: 'groc' },
    { id: 'fuel', name: 'Fuel', amount: 6200, date: '2026-12-02' },
  ],
});

describe('budgets tracked with receipts', () => {
  it('takes each receipt off the budget', () => {
    const p = budgetProgress(month(), month().expenses[1]);
    expect(p).toMatchObject({ budget: 40000, spent: 14445, left: 25555 });
    expect(p.receipts.map((r) => r.id)).toEqual(['r1', 'r2']); // newest first
  });

  it('counts the budget once in what is left to save, not the budget plus the receipts', () => {
    const s = summarize(month());
    expect(s.expenses).toBe(95000 + 40000);
    expect(s.oneOff).toBe(6200);
    expect(s.leftover).toBe(400000 - 135000 - 6200);
    expect(looseSpending(month()).map((o) => o.id)).toEqual(['fuel']);
  });

  it('counts overspending', () => {
    const m = month();
    m.oneOffs.push({ id: 'r3', name: 'Carrefour', amount: 30000, budget: 'groc' });
    expect(billCost(m, m.expenses[1])).toBe(44445);
    expect(budgetProgress(m, m.expenses[1]).left).toBe(-4445);
    expect(summarize(m).expenses).toBe(95000 + 44445);
  });

  it('treats receipts as ordinary spending once the budget is turned off or deleted', () => {
    const off = month();
    off.expenses[1] = { ...off.expenses[1], tracked: false };
    expect(summarize(off).oneOff).toBe(4835 + 9610 + 6200);
    const gone = month();
    gone.expenses = gone.expenses.filter((e) => e.id !== 'groc');
    expect(summarize(gone).oneOff).toBe(4835 + 9610 + 6200);
  });

  it('splits the budget between incomes like any shared bill', () => {
    const { shared } = perPerson(month());
    expect(shared).toBe(95000 + 40000 + 6200);
  });

  it('carries the budget into a new month without the receipts', () => {
    const data = ensureMonth({ version: 1, months: { '2026-12': month() } }, '2027-01');
    const jan = data.months['2027-01'];
    expect(jan.expenses.find((e) => e.name === 'Groceries')).toMatchObject({ tracked: true, amount: 40000 });
    expect(jan.oneOffs).toEqual([]);
  });

  it('syncs the budget flag, the link and the receipt lines', () => {
    const data = { version: 1 as const, months: { '2026-12': month() } };
    const back = fromRecords(toRecords(data), data);
    expect(back.months['2026-12']).toEqual(data.months['2026-12']);
  });
});
