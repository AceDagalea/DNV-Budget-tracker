import {
  addMonth,
  storedIsReadable,
  deductibleAmount,
  deleteMonth,
  emptyData,
  ensureMonth,
  history,
  monthKey,
  monthLabel,
  monthShort,
  nearestMonth,
  parsePercent,
  parseStored,
  perPerson,
  recentItems,
  savingsTrend,
  shiftMonth,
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
    expect(monthShort('2026-03')).toBe('Mar');
    expect(monthShort('2026-12')).toBe('Dec');
  });

  it('starts a new month empty when there is no earlier data', () => {
    const d = ensureMonth(emptyData(), '2026-11');
    expect(d.months['2026-11']).toEqual({ month: '2026-11', incomes: [], expenses: [], oneOffs: [] });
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
      oneOff: 0,
      leftover: 380000,
      deductible: 0,
    });

    const over = upsertItem(emptyData(), '2026-11', 'expenses', rent);
    expect(summarize(over.months['2026-11']).leftover).toBe(-120000);
  });

  it('lists history newest first with running savings', () => {
    const d = {
      version: 1 as const,
      months: {
        '2026-09': { month: '2026-09', incomes: [{ ...salary, amount: 100000 }], expenses: [], oneOffs: [] },
        '2026-11': { month: '2026-11', incomes: [{ ...salary, amount: 300000 }], expenses: [], oneOffs: [] },
        '2026-10': { month: '2026-10', incomes: [], expenses: [{ ...rent, amount: 50000 }], oneOffs: [] },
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

describe('tax-deductible expenses', () => {
  it('computes the deductible share, rounded to the cent', () => {
    expect(deductibleAmount({ id: 'a', name: 'Internet', amount: 6590 })).toBe(0);
    expect(deductibleAmount({ id: 'a', name: 'Internet', amount: 6590, deductiblePercent: 100 })).toBe(6590);
    expect(deductibleAmount({ id: 'a', name: 'Internet', amount: 6590, deductiblePercent: 50 })).toBe(3295);
    // 30% of €65.90 = €19.77
    expect(deductibleAmount({ id: 'a', name: 'Internet', amount: 6590, deductiblePercent: 30 })).toBe(1977);
    // 33.33% of €100.01 = 3333.33 cents -> €33.33
    expect(deductibleAmount({ id: 'a', name: 'x', amount: 10001, deductiblePercent: 33.33 })).toBe(3333);
  });

  it('adds deductible amounts to the month summary', () => {
    let d = upsertItem(emptyData(), '2026-11', 'expenses', { ...rent, deductiblePercent: 30 });
    d = upsertItem(d, '2026-11', 'expenses', { id: 'c', name: 'Cuota', amount: 23000, deductiblePercent: 100 });
    d = upsertItem(d, '2026-11', 'expenses', { id: 'g', name: 'Groceries', amount: 40000 });
    expect(summarize(d.months['2026-11']).deductible).toBe(36000 + 23000);
  });

  it('carries the deductible setting into the next month', () => {
    let d = upsertItem(emptyData(), '2026-11', 'expenses', { ...rent, deductiblePercent: 30 });
    d = ensureMonth(d, '2026-12');
    expect(d.months['2026-12'].expenses[0].deductiblePercent).toBe(30);
  });

  it.each([
    ['100', 100],
    ['30', 30],
    ['33.5', 33.5],
    ['33,5', 33.5],
    ['25 %', 25],
  ])('parses %p as %p percent', (input, value) => {
    expect(parsePercent(input)).toBe(value);
  });

  it.each(['', '0', '101', '-5', 'abc', '12.345'])('rejects %p', (input) => {
    expect(parsePercent(input)).toBeNull();
  });
});

describe('adding past months', () => {
  const base = () => {
    let d = upsertItem(emptyData(), '2026-06', 'expenses', { ...rent, amount: 110000 });
    d = upsertItem(d, '2026-11', 'expenses', rent);
    return d;
  };

  it('finds the nearest month with data, preferring earlier ones', () => {
    const d = base();
    expect(nearestMonth(d, '2026-09')).toBe('2026-06');
    expect(nearestMonth(d, '2026-01')).toBe('2026-06');
    expect(nearestMonth(d, '2026-12')).toBe('2026-11');
    expect(nearestMonth(emptyData(), '2026-01')).toBeUndefined();
  });

  it('copies items from the nearest month', () => {
    const d = addMonth(base(), '2026-09', 'copy');
    expect(d.months['2026-09'].expenses[0].amount).toBe(110000);
    // before all existing data: copies the earliest later month
    const e = addMonth(base(), '2025-12', 'copy');
    expect(e.months['2025-12'].expenses[0].amount).toBe(110000);
  });

  it('can start a month empty', () => {
    const d = addMonth(base(), '2026-09', 'empty');
    expect(d.months['2026-09']).toEqual({ month: '2026-09', incomes: [], expenses: [], oneOffs: [] });
  });

  it('never overwrites a month that already exists', () => {
    const d = base();
    expect(addMonth(d, '2026-06', 'empty')).toBe(d);
  });

  it('shows added months in history in date order', () => {
    const d = addMonth(base(), '2026-09', 'copy');
    expect(history(d).map((r) => r.month)).toEqual(['2026-11', '2026-09', '2026-06']);
  });

  it('deletes a month and leaves the others', () => {
    const d = deleteMonth(base(), '2026-06');
    expect(Object.keys(d.months)).toEqual(['2026-11']);
    const same = base();
    expect(deleteMonth(same, '2020-01')).toBe(same);
  });
});

describe('one-off expenses', () => {
  it('count toward leftover and deductible totals', () => {
    let d = upsertItem(emptyData(), '2026-11', 'incomes', salary);
    d = upsertItem(d, '2026-11', 'expenses', rent);
    d = upsertItem(d, '2026-11', 'oneOffs', { id: 'l', name: 'New laptop', amount: 100000, deductiblePercent: 100 });
    d = upsertItem(d, '2026-11', 'oneOffs', { id: 'd', name: 'Dinner out', amount: 8000 });
    const s = summarize(d.months['2026-11']);
    expect(s.oneOff).toBe(108000);
    expect(s.leftover).toBe(350000 - 120000 - 108000);
    expect(s.deductible).toBe(100000);
  });

  it('are not carried into new months, but income and fixed expenses are', () => {
    let d = upsertItem(emptyData(), '2026-10', 'incomes', salary);
    d = upsertItem(d, '2026-10', 'expenses', rent);
    d = upsertItem(d, '2026-10', 'oneOffs', { id: 'l', name: 'Laptop', amount: 100000 });
    const next = ensureMonth(d, '2026-11').months['2026-11'];
    expect(next.incomes).toHaveLength(1);
    expect(next.expenses).toHaveLength(1);
    expect(next.oneOffs).toEqual([]);
    const past = addMonth(d, '2026-08', 'copy').months['2026-08'];
    expect(past.expenses.map((e) => e.name)).toEqual(['Rent']);
    expect(past.oneOffs).toEqual([]);
  });

  it('upgrades older saved data that has no one-off list', () => {
    const old = JSON.stringify({ version: 1, months: { '2026-11': { month: '2026-11', incomes: [], expenses: [rent] } } });
    expect(parseStored(old).months['2026-11'].oneOffs).toEqual([]);
    expect(parseStored(old).months['2026-11'].expenses).toEqual([rent]);
  });
});

describe('paid from', () => {
  const month = () => {
    let d = upsertItem(emptyData(), '2026-11', 'incomes', { id: 'i', name: 'Ian', amount: 300000 });
    d = upsertItem(d, '2026-11', 'incomes', { id: 'w', name: 'Partner', amount: 100000 });
    d = upsertItem(d, '2026-11', 'expenses', { id: 'r', name: 'Rent', amount: 120000 }); // shared
    d = upsertItem(d, '2026-11', 'expenses', { id: 'c', name: 'Cuota', amount: 23000, paidFrom: 'Ian' });
    d = upsertItem(d, '2026-11', 'oneOffs', { id: 'g', name: 'Gym', amount: 4000, paidFrom: 'Partner' });
    return d;
  };

  it('splits shared costs by income and charges own costs to their payer', () => {
    const { people, shared } = perPerson(month().months['2026-11']);
    expect(shared).toBe(120000);
    expect(people).toEqual([
      { name: 'Ian', income: 300000, own: 23000, sharedPart: 90000, left: 187000 },
      { name: 'Partner', income: 100000, own: 4000, sharedPart: 30000, left: 66000 },
    ]);
    // everyone's leftover adds up to the month's leftover
    expect(people[0].left + people[1].left).toBe(summarize(month().months['2026-11']).leftover);
  });

  it('keeps cents exact when the split is uneven', () => {
    let d = upsertItem(emptyData(), '2026-11', 'incomes', { id: 'a', name: 'A', amount: 100 });
    d = upsertItem(d, '2026-11', 'incomes', { id: 'b', name: 'B', amount: 100 });
    d = upsertItem(d, '2026-11', 'incomes', { id: 'c', name: 'C', amount: 100 });
    d = upsertItem(d, '2026-11', 'expenses', { id: 'x', name: 'X', amount: 100 });
    const parts = perPerson(d.months['2026-11']).people.map((p) => p.sharedPart);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(100);
    expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
  });

  it('treats a payer that no longer exists as shared', () => {
    const d = removeItem(month(), '2026-11', 'incomes', 'w');
    const { people, shared } = perPerson(d.months['2026-11']);
    expect(shared).toBe(124000);
    expect(people).toHaveLength(1);
  });

  it('follows an income when it is renamed', () => {
    const d = upsertItem(month(), '2026-11', 'incomes', { id: 'w', name: 'Ana', amount: 100000 });
    expect(d.months['2026-11'].oneOffs[0].paidFrom).toBe('Ana');
  });

  it('carries the payer into the next month', () => {
    const d = ensureMonth(month(), '2026-12');
    expect(d.months['2026-12'].expenses.find((e) => e.name === 'Cuota')?.paidFrom).toBe('Ian');
  });
});

describe('redesign helpers', () => {
  it('splits shared costs equally when asked', () => {
    let d = upsertItem(emptyData(), '2026-11', 'incomes', { id: 'i', name: 'Ian', amount: 300000 });
    d = upsertItem(d, '2026-11', 'incomes', { id: 'w', name: 'Ana', amount: 100000 });
    d = upsertItem(d, '2026-11', 'expenses', { id: 'r', name: 'Rent', amount: 120000 });
    const { people } = perPerson(d.months['2026-11'], 'equal');
    expect(people.map((p) => p.sharedPart)).toEqual([60000, 60000]);
  });

  it('shifts months across years', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-11', 2)).toBe('2027-01');
  });

  it('builds a savings trend with gaps', () => {
    let d = upsertItem(emptyData(), '2026-09', 'incomes', salary);
    d = upsertItem(d, '2026-11', 'incomes', { ...salary, amount: 100 });
    const t = savingsTrend(d, '2026-11', 3);
    expect(t.map((x) => x.month)).toEqual(['2026-09', '2026-10', '2026-11']);
    expect(t[1].saved).toBeNull();
    expect(t[0].saved).toBe(350000);
  });

  it('lists recent item names, newest first and unique', () => {
    let d = upsertItem(emptyData(), '2026-10', 'oneOffs', { id: 'a', name: 'Mercadona', amount: 100, category: 'food' });
    d = upsertItem(d, '2026-11', 'oneOffs', { id: 'b', name: 'Fuel', amount: 100 });
    d = upsertItem(d, '2026-11', 'oneOffs', { id: 'c', name: 'mercadona', amount: 200 });
    expect(recentItems(d, 'oneOffs').map((i) => i.name)).toEqual(['mercadona', 'Fuel']);
  });

  it('keeps preferences when loading', () => {
    const raw = JSON.stringify({ version: 1, months: {}, prefs: { split: 'equal' } });
    expect(parseStored(raw).prefs).toEqual({ appearance: 'system', split: 'equal', onboarded: false });
  });
});

describe('partnerOn', () => {
  const { partnerOn, defaultPrefs, emptyMonth } = require('../budget') as typeof import('../budget');
  const two = {
    ...emptyMonth('2026-11'),
    incomes: [
      { id: 'a', name: 'Ian', amount: 1 },
      { id: 'b', name: 'Ana', amount: 1 },
    ],
  };
  const one = { ...emptyMonth('2026-11'), incomes: [{ id: 'a', name: 'Ian', amount: 1 }] };
  it('follows the data when not set', () => {
    expect(partnerOn(defaultPrefs(), two)).toBe(true);
    expect(partnerOn(defaultPrefs(), one)).toBe(false);
    expect(partnerOn(defaultPrefs(), undefined)).toBe(false);
  });
  it('uses the setting when set', () => {
    expect(partnerOn({ ...defaultPrefs(), partner: false }, two)).toBe(false);
    expect(partnerOn({ ...defaultPrefs(), partner: true }, one)).toBe(true);
  });
});

describe('storedIsReadable', () => {
  it('accepts nothing saved yet and valid data', () => {
    expect(storedIsReadable(null)).toBe(true);
    expect(storedIsReadable(JSON.stringify({ version: 1, months: {} }))).toBe(true);
  });
  it('flags damaged or unknown data, so it is kept instead of overwritten', () => {
    expect(storedIsReadable('{"version":1,"months":')).toBe(false);
    expect(storedIsReadable(JSON.stringify({ version: 2, months: {} }))).toBe(false);
    expect(storedIsReadable('null')).toBe(false);
  });
});
