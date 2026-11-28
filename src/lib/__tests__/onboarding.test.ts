import { BudgetData } from '../budget';
import { applyOnboarding } from '../onboarding';

const empty = (): BudgetData => ({ version: 1, months: {} });

describe('applyOnboarding', () => {
  it('adds incomes and bills to the month', () => {
    const d = applyOnboarding(empty(), '2026-11', {
      people: [
        { name: 'Ian', amount: 350000 },
        { name: 'Ana', amount: 240000 },
      ],
      bills: [{ name: 'Rent or mortgage', amount: 125000 }],
    });
    const m = d.months['2026-11'];
    expect(m.incomes.map((i) => [i.name, i.amount])).toEqual([
      ['Ian', 350000],
      ['Ana', 240000],
    ]);
    expect(m.expenses[0]).toMatchObject({ name: 'Rent or mortgage', amount: 125000, category: 'home' });
  });

  it('updates existing names instead of duplicating, and skips blank names', () => {
    const once = applyOnboarding(empty(), '2026-11', { people: [{ name: 'Ian', amount: 100 }], bills: [{ name: 'Gym', amount: 50 }] });
    const twice = applyOnboarding(once, '2026-11', {
      people: [
        { name: 'ian ', amount: 200 },
        { name: '  ', amount: 999 },
      ],
      bills: [{ name: 'gym', amount: 60 }],
    });
    const m = twice.months['2026-11'];
    expect(m.incomes).toHaveLength(1);
    expect(m.incomes[0]).toMatchObject({ name: 'Ian', amount: 200, id: once.months['2026-11'].incomes[0].id });
    expect(m.expenses).toHaveLength(1);
    expect(m.expenses[0].amount).toBe(60);
  });
});
