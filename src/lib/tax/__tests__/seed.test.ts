import { emptyData } from '../../budget';
import { computeModelo130 } from '../modelo130';
import { defaultTaxSettings, expensesFromBox02, seedBefore, trackQuarter } from '../tracker';

const base = { ...defaultTaxSettings(), autonomoIncome: 'Ian', prevYear: { kind: 'amount' as const, amount: 3000000 } };

/** Started using the app in October: only Oct and Nov 2026 have data, €3,000/month, €200 deductible. */
function startedInOctober() {
  const d = emptyData();
  for (const key of ['2026-10', '2026-11']) {
    d.months[key] = {
      month: key,
      incomes: [{ id: key + 'i', name: 'Ian', amount: 300000 }],
      expenses: [{ id: key + 'c', name: 'Cuota', amount: 20000, deductiblePercent: 100 }],
      oneOffs: [],
    };
  }
  return d;
}

/** Filed forms for Q1–Q3, computed with the app's own rules so the numbers are consistent. */
function filedForms() {
  const previous: { box07: number; box15: number; box16: number; box19: number }[] = [];
  const filed: Record<number, object> = {};
  const totals = [
    [900000, 150000],
    [1800000, 300000],
    [2700000, 450000],
  ];
  totals.forEach(([income, expenses], i) => {
    const r = computeModelo130({
      year: 2026,
      quarter: (i + 1) as 1 | 2 | 3,
      income,
      expenses,
      retenciones: 0,
      simplified: true,
      art26Reduction: false,
      prevYearNetIncome: 3000000,
      reducedRate: false,
      previous: [...previous],
    });
    const f = { box07: r.box07, box15: r.box15, box16: r.box16, box19: r.box19 };
    previous.push(f);
    filed[i + 1] = { ...f, box01: r.box01, box02: r.box02, box06: 0 };
  });
  return filed as typeof base.filed;
}

describe('expensesFromBox02', () => {
  it('takes the 5% allowance back out', () => {
    // E = 4,500, allowance 5% of 22,500 = 1,125, box 02 = 5,625
    expect(expensesFromBox02(2700000, 562500, base)).toBe(450000);
  });
  it('takes a capped €2,000 allowance back out', () => {
    expect(expensesFromBox02(10000000, 1200000, base)).toBe(1000000);
  });
  it('leaves box 02 alone with no profit, normal method or art. 26', () => {
    expect(expensesFromBox02(100000, 300000, base)).toBe(300000);
    expect(expensesFromBox02(2700000, 450000, { ...base, method: 'normal' })).toBe(450000);
    expect(expensesFromBox02(2700000, 450000, { ...base, art26Reduction: true })).toBe(450000);
  });
});

describe('starting mid-year with imported forms', () => {
  const today = new Date(2026, 10, 28);

  it('uses the latest filed form for January to September, and the app after that', () => {
    const s = { ...base, filed: filedForms() };
    const t = trackQuarter(startedInOctober(), s, 2026, 4, today);
    expect(t.income).toBe(2700000 + 600000);
    expect(t.expenses).toBe(450000 + 40000);
    expect(t.missingMonths).toEqual([]);
    expect(t.seededFrom).toEqual({ quarter: 3, throughMonth: '2026-09' });
    expect(t.previousSources).toEqual(['filed', 'filed', 'filed']);
  });

  it('gives the same Q4 as if every month had been entered in the app', () => {
    const s = { ...base, filed: filedForms() };
    const full = emptyData();
    for (let m = 1; m <= 11; m++) {
      const key = `2026-${String(m).padStart(2, '0')}`;
      full.months[key] = {
        month: key,
        incomes: [{ id: key, name: 'Ian', amount: 300000 }],
        expenses: [{ id: key + 'c', name: 'Cuota', amount: m <= 9 ? 50000 : 20000, deductiblePercent: 100 }],
        oneOffs: [],
      };
    }
    const seeded = trackQuarter(startedInOctober(), s, 2026, 4, today);
    const typed = trackQuarter(full, s, 2026, 4, today);
    expect(seeded.result.box19).toBe(typed.result.box19);
  });

  it('without forms, the months before the app count as zero', () => {
    const t = trackQuarter(startedInOctober(), base, 2026, 4, today);
    expect(t.income).toBe(600000);
    expect(t.missingMonths).toHaveLength(9);
    expect(t.seededFrom).toBeUndefined();
  });

  it('seeds an unfiled quarter from the latest earlier form', () => {
    const forms = filedForms();
    const s = { ...base, filed: { 1: forms[1], 2: forms[2] } };
    expect(seedBefore(s, 2026, 4)?.quarter).toBe(2);
    const t = trackQuarter(startedInOctober(), s, 2026, 4, today);
    expect(t.previousSources).toEqual(['filed', 'filed', 'estimated']);
    expect(t.missingMonths).toEqual(['2026-07', '2026-08', '2026-09']);
  });

  it('ignores forms typed in by hand without boxes 01 and 02', () => {
    const s = { ...base, filed: { 3: { box07: 100, box15: 0, box16: 0, box19: 100 } } };
    expect(seedBefore(s, 2026, 4)).toBeUndefined();
  });
});

it('rebuilds a filed quarter from its own form when viewing it', () => {
  // Q1: income 9,000, expenses 1,500 + 5% allowance 375 = 1,875, 20% of 7,125 = 1,425.
  const filed = { box01: 900000, box02: 187500, box06: 0, box07: 142500, box15: 0, box16: 0, box19: 142500 };
  const t = trackQuarter(emptyData(), { ...base, filed: { 1: filed } }, 2026, 1, new Date(2026, 10, 28));
  expect(t.income).toBe(900000);
  expect(t.missingMonths).toEqual([]);
  expect(t.result.box19).toBe(142500);
});
