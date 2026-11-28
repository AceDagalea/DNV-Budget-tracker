import {
  emptyData,
  ensureMonth,
  history,
  monthKey,
  monthLabel,
  parseStored,
  removeItem,
  summarize,
  upsertItem,
} from '../budget';

const rent = { id: 'rent', name: 'Rent', amount: 120000 };
const salary = { id: 'pay', name: 'Ian', amount: 350000 };

describe('months', () => {
  it('builds keys and labels', () => {
    expect(monthKey(new Date(2026, 0, 15))).toBe('2026-01');
    expect(monthKey(new Date(2026, 10, 28))).toBe('2026-11');
    expect(monthLabel('2026-11')).toBe('November 2026');
  });

  it('starts a new month empty when there is no earlier data', () => {
    const d = ensureMonth(emptyData(), '2026-11');
    expect(d.months['2026-11']).toEqual({ month: '2026-11', incomes: [], expenses: [] });
  });

  it('copies the latest earlier month into a new month', () => {
    let d = upsertItem(emptyData(), '2026-10', 'expenses', rent);
    d = upsertItem(d, '2026-10', 'incomes', salary);
    d = ensureMonth(d, '2026-12');
    expect(d.months['2026-12'].expenses.map((e) => e.name)).toEqual(['Rent']);
    expect(d.months['2026-12'].incomes[0].amount).toBe(350000);
    // copies get their own ids so editing one month can't touch another
    expect(d.months['2026-12'].expenses[0].id).not.toBe('rent');
  });

  it('does not overwrite an existing month', () => {
    const d = upsertItem(emptyData(), '2026-11', 'expenses', rent);
    expect(ensureMonth(d, '2026-11')).toBe(d);
  });
});

describe('editing items', () => {
  it('adds, edits and removes without touching other months', () => {
    let d = upsertItem(emptyData(), '2026-10', 'expenses', rent);
    d = ensureMonth(d, '2026-11');
    const novRent = d.months['2026-11'].expenses[0];
    d = upsertItem(d, '2026-11', 'expenses', { ...novRent, amount: 130000 });
    expect(d.months['2026-11'].expenses[0].amount).toBe(130000);
    expect(d.months['2026-10'].expenses[0].amount).toBe(120000);

    d = removeItem(d, '2026-11', 'expenses', novRent.id);
    expect(d.months['2026-11'].expenses).toEqual([]);
    expect(d.months['2026-10'].expenses).toHaveLength(1);
  });

  it('ignores removal in a month that does not exist', () => {
    const d = emptyData();
    expect(removeItem(d, '2026-01', 'expenses', 'x')).toBe(d);
  });
});

describe('summaries', () => {
  it('computes leftover, which can be negative', () => {
    let d = upsertItem(emptyData(), '2026-11', 'incomes', salary);
    d = upsertItem(d, '2026-11', 'incomes', { id: 'w', name: 'Partner', amount: 150000 });
    d = upsertItem(d, '2026-11', 'expenses', rent);
    expect(summarize(d.months['2026-11'])).toEqual({
      month: '2026-11',
      income: 500000,
      expenses: 120000,
      leftover: 380000,
    });

    const over = upsertItem(emptyData(), '2026-11', 'expenses', rent);
    expect(summarize(over.months['2026-11']).leftover).toBe(-120000);
  });

  it('lists history newest first with running savings', () => {
    const d = {
      version: 1 as const,
      months: {
        '2026-09': { month: '2026-09', incomes: [{ ...salary, amount: 100000 }], expenses: [] },
        '2026-11': { month: '2026-11', incomes: [{ ...salary, amount: 300000 }], expenses: [] },
        '2026-10': { month: '2026-10', incomes: [], expenses: [{ ...rent, amount: 50000 }] },
      },
    };
    const rows = history(d);
    expect(rows.map((r) => r.month)).toEqual(['2026-11', '2026-10', '2026-09']);
    expect(rows.map((r) => r.cumulativeSavings)).toEqual([350000, 50000, 100000]);
  });
});

describe('parseStored', () => {
  it('falls back to empty data for missing or broken storage', () => {
    expect(parseStored(null)).toEqual(emptyData());
    expect(parseStored('not json')).toEqual(emptyData());
    expect(parseStored('{"version":2}')).toEqual(emptyData());
  });

  it('reads valid data', () => {
    const d = upsertItem(emptyData(), '2026-11', 'expenses', rent);
    expect(parseStored(JSON.stringify(d))).toEqual(d);
  });
});
