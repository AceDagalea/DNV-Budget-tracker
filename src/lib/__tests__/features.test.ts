import { budgetData, budgetRecord, defaultPrefs, parseStored, summarize } from '../budget';
import type { BudgetData, MonthRecord } from '../budget';
import { goalProgress } from '../goals';
import { applyOnboarding } from '../onboarding';
import { csvCell, esEuro, toCsv } from '../reports/format';
import { expensesCsv, invoicesCsv, quarterExpenses, quarterInvoices } from '../reports/quarterPack';
import { yearSummary } from '../reports/yearSummary';
import { defaultTaxSettings } from '../tax/tracker';

const month: MonthRecord = {
  month: '2026-12',
  incomes: [
    { id: 'a', name: 'Ian', amount: 300000 },
    { id: 'b', name: 'Ana', amount: 200000 },
  ],
  expenses: [{ id: 'e', name: 'Rent', amount: 100000 }],
  oneOffs: [],
};

describe('Just me budget', () => {
  it('counts only this person’s income when the partner budget is off', () => {
    const prefs = { ...defaultPrefs(), partner: false, me: 'Ian' };
    expect(summarize(budgetRecord(prefs, month)).income).toBe(300000);
    expect(summarize(budgetRecord({ ...prefs, me: undefined }, month)).income).toBe(300000);
    expect(summarize(budgetRecord({ ...prefs, partner: true }, month)).income).toBe(500000);
    const d: BudgetData = { version: 1, months: { '2026-12': month } };
    expect(budgetData(prefs, d).months['2026-12'].incomes).toHaveLength(1);
    expect(budgetData({ ...prefs, partner: undefined }, d)).toBe(d);
  });
});

describe('onboarding marks the autónomo fee as a business expense', () => {
  it('sets 100% deductible on the fee only', () => {
    const d = applyOnboarding({ version: 1, months: {} }, '2026-12', {
      people: [{ name: 'Ian', amount: 1 }],
      bills: [
        { name: 'Autónomo fee', amount: 30000 },
        { name: 'Gym', amount: 4000 },
      ],
    });
    const [fee, gym] = d.months['2026-12'].expenses;
    expect(fee.deductiblePercent).toBe(100);
    expect(gym.deductiblePercent).toBeUndefined();
  });
});

describe('saved data keeps the new lists', () => {
  it('reads invoices, clients, goals, records and the business profile back', () => {
    const raw = JSON.stringify({ version: 1, months: {}, invoices: [{ id: 'i' }], clients: [{ id: 'c' }], goals: [{ id: 'g' }], billingLog: [{ id: 'r' }], business: { name: 'x' }, junk: 1 });
    const d = parseStored(raw);
    expect(d.invoices).toHaveLength(1);
    expect(d.clients).toHaveLength(1);
    expect(d.goals).toHaveLength(1);
    expect(d.billingLog).toHaveLength(1);
    expect(d.business).toEqual({ name: 'x' });
    expect((d as Record<string, unknown>).junk).toBeUndefined();
  });
});

describe('goals', () => {
  it('works out progress and the monthly amount needed', () => {
    const g = { id: 'g', name: 'Car', target: 600000, saved: 150000, by: '2027-05', createdAt: '', updatedAt: '' };
    expect(goalProgress(g, '2026-12')).toEqual({ pct: 25, left: 450000, monthsLeft: 6, perMonth: 75000, done: false });
    expect(goalProgress({ ...g, saved: 700000 }, '2026-12').done).toBe(true);
  });
});

describe('gestor pack', () => {
  const d: BudgetData = {
    version: 1,
    months: {
      '2026-10': {
        month: '2026-10',
        incomes: [],
        expenses: [{ id: 'f', name: 'Cuota autónomo', amount: 30000, deductiblePercent: 100 }],
        oneOffs: [{ id: 'o', name: '=HYPERLINK("x")', amount: 12100, deductiblePercent: 100, ivaRate: 21, date: '2026-10-05' }],
      },
    },
    invoices: [
      {
        id: 'i',
        origin: 'logged',
        status: 'issued',
        type: 'F1',
        series: 'A',
        fullNumber: 'A-7',
        issueDate: '2026-11-02',
        client: { name: 'Cliente; SL', taxId: 'B12345674', country: 'ES', isBusiness: true },
        lines: [{ id: 'l', description: 'x', quantity: 1, unitPrice: 100000, ivaRate: 21 }],
        treatment: 'standard',
        retencionPct: 15,
        createdAt: '',
        updatedAt: '',
      },
    ],
  };
  it('exports invoices and expenses as Spanish CSV, safe against formulas', () => {
    const ic = invoicesCsv(quarterInvoices(d, 2026, 4));
    expect(ic.startsWith('﻿Fecha;')).toBe(true);
    expect(ic).toContain('02/11/2026;A-7;F1;"Cliente; SL";B12345674;ES;1000,00;21%;210,00;15;150,00;1210,00');
    const ec = expensesCsv(quarterExpenses(d, 2026, 4), 'general');
    expect(ec).toContain(`'=HYPERLINK`);
    expect(ec).toContain('121,00;21%;100,00;21,00;100;100,00;21,00');
    expect(csvCell('-12,50')).toBe('-12,50');
    expect(toCsv([['a', 'b']])).toBe('﻿a;b\r\n');
    expect(esEuro(123456)).toBe('1.234,56 €');
  });
  it('sums the year', () => {
    const y = yearSummary(d, { ...defaultTaxSettings(), incomeFrom: 'invoices' }, 2026, new Date(2026, 11, 8));
    expect(y.income).toBe(100000);
    expect(y.expenses).toBe(30000 + 10000);
    expect(y.retenciones).toBe(15000);
    expect(y.ivaCharged).toBe(21000);
    expect(y.ivaDeducted).toBe(2100);
    expect(y.results303[3]).toBe(21000 - 2100);
  });
});
