import type { BudgetData, LineItem } from '../../budget';
import type { Invoice } from '../../invoices/types';
import { checkCuota, cuotaFor, tramoFor, TRAMOS_2026 } from '../cuota';
import { daysBetween, deadlineFor, nextWorkingDay, reminderDays, upcomingDeadlines } from '../deadlines';
import { deductibleIva, irpfExpense, splitIva } from '../iva';
import { computeModelo303 } from '../modelo303';
import { defaultTaxSettings, trackQuarter } from '../tracker';

const inv = (over: Partial<Invoice>): Invoice => ({
  id: Math.random().toString(36),
  origin: 'logged',
  status: 'issued',
  type: 'F1',
  series: 'X',
  fullNumber: 'X-1',
  issueDate: '2026-04-10',
  client: { name: 'C', taxId: 'B12345674', country: 'ES', isBusiness: true },
  lines: [{ id: 'l', description: 'Work', quantity: 1, unitPrice: 100000, ivaRate: 21 }],
  treatment: 'standard',
  retencionPct: 15,
  createdAt: '',
  updatedAt: '',
  ...over,
});
const exp = (over: Partial<LineItem>): LineItem => ({ id: Math.random().toString(36), name: 'x', amount: 12100, ...over });

describe('IVA on expenses', () => {
  it('splits IVA out of a paid amount', () => {
    expect(splitIva(12100, 21)).toEqual({ base: 10000, iva: 2100 });
    expect(splitIva(5000, undefined)).toEqual({ base: 5000, iva: 0 });
  });
  it('counts only the base for income tax when IVA is recovered, the full amount when exempt', () => {
    const fuel = exp({ deductiblePercent: 50, ivaRate: 21 });
    expect(irpfExpense(fuel, 'general')).toBe(5000);
    expect(irpfExpense(fuel, 'exempt')).toBe(6050);
    expect(deductibleIva(fuel)).toEqual({ base: 5000, iva: 1050 });
    expect(irpfExpense(exp({}), 'general')).toBe(0);
  });
});

describe('Modelo 303', () => {
  const data = (): BudgetData => ({
    version: 1,
    months: {
      '2026-04': { month: '2026-04', incomes: [], expenses: [exp({ deductiblePercent: 100, ivaRate: 21 })], oneOffs: [exp({ amount: 11000, deductiblePercent: 100, ivaRate: 10 })] },
    },
    invoices: [
      inv({}),
      inv({ issueDate: '2026-05-02', lines: [{ id: 'a', description: 'Books', quantity: 2, unitPrice: 1000, ivaRate: 4 }] }),
      inv({ issueDate: '2026-05-03', treatment: 'euServices', retencionPct: 0, client: { name: 'GmbH', taxId: 'DE123', country: 'DE', isBusiness: true } }),
      inv({ issueDate: '2026-06-03', status: 'draft' }),
      inv({ issueDate: '2026-06-04', status: 'cancelled' }),
      inv({ issueDate: '2026-07-01' }),
    ],
  });
  it('fills the boxes for the quarter', () => {
    const r = computeModelo303(data(), 2026, 2);
    expect(r.boxes['07']).toBe(100000);
    expect(r.boxes['09']).toBe(21000);
    expect(r.boxes['01']).toBe(2000);
    expect(r.boxes['03']).toBe(80);
    // Services to an EU business go in box 59 (AEAT 2026: box 120 excludes intra-EU services).
    expect(r.boxes['59']).toBe(100000);
    expect(r.boxes['120']).toBeUndefined();
    expect(r.boxes['27']).toBe(21080);
    expect(r.boxes['28']).toBe(20000);
    expect(r.boxes['29']).toBe(2100 + 1000);
    expect(r.boxes['46']).toBe(21080 - 3100);
    expect(r.toPay).toBe(17980);
    expect(r.invoiceCount).toBe(3);
  });
  it('offsets a negative quarter against the next one', () => {
    const d: BudgetData = {
      version: 1,
      months: { '2026-02': { month: '2026-02', incomes: [], expenses: [], oneOffs: [exp({ amount: 121000, deductiblePercent: 100, ivaRate: 21 })] } },
      invoices: [inv({ issueDate: '2026-04-15' })],
    };
    const q1 = computeModelo303(d, 2026, 1);
    expect(q1.result).toBe(-21000);
    expect(q1.toOffsetOrRefund).toBe(21000);
    const q2 = computeModelo303(d, 2026, 2);
    expect(q2.boxes['110']).toBe(21000);
    expect(q2.boxes['78']).toBe(21000);
    expect(q2.result).toBe(0);
    const carried = computeModelo303({ ...d, months: {} }, 2026, 2, 5000);
    expect(carried.result).toBe(16000);
    expect(carried.offsetLeft).toBe(0);
  });
  it('puts rectifying invoices in the modification boxes', () => {
    const d: BudgetData = { version: 1, months: {}, invoices: [inv({ type: 'R1', lines: [{ id: 'r', description: 'x', quantity: -1, unitPrice: 10000, ivaRate: 21 }] })] };
    const r = computeModelo303(d, 2026, 2);
    expect(r.boxes['14']).toBe(-10000);
    expect(r.boxes['15']).toBe(-2100);
    expect(r.boxes['27']).toBe(-2100);
  });
});

describe('Modelo 130 with invoices', () => {
  it('takes income and retenciones from invoices and expenses without recoverable IVA', () => {
    const d: BudgetData = {
      version: 1,
      months: {
        '2026-04': { month: '2026-04', incomes: [{ id: 'i', name: 'Ian', amount: 999999 }], expenses: [exp({ deductiblePercent: 100, ivaRate: 21 })], oneOffs: [] },
        '2026-05': { month: '2026-05', incomes: [], expenses: [], oneOffs: [] },
        '2026-06': { month: '2026-06', incomes: [], expenses: [], oneOffs: [] },
      },
      invoices: [inv({}), inv({ issueDate: '2026-06-30' })],
    };
    const s = { ...defaultTaxSettings(), autonomoIncome: 'Ian', incomeFrom: 'invoices' as const, filed: { 1: { box01: 0, box02: 0, box07: 0, box15: 0, box16: 0, box19: 0 } } };
    const t = trackQuarter(d, s, 2026, 2, new Date(2026, 6, 5));
    expect(t.income).toBe(200000);
    expect(t.result.box06).toBe(30000);
    // Only the base of the expense counts: its IVA is recovered on Modelo 303.
    expect(t.expenses).toBe(10000);
  });
});

describe('deadlines', () => {
  it('moves a deadline off weekends and holidays', () => {
    expect(nextWorkingDay('2027-01-30')).toBe('2027-02-01'); // Saturday
    expect(nextWorkingDay('2026-10-20')).toBe('2026-10-20'); // Tuesday
    expect(nextWorkingDay('2027-01-01')).toBe('2027-01-04');
  });
  it('gives windows, direct-debit cut-off and forms', () => {
    expect(deadlineFor(2026, 4)).toEqual({
      year: 2026,
      quarter: 4,
      opens: '2027-01-01',
      closes: '2027-02-01',
      directDebitBy: '2027-01-25',
      forms: ['130', '303', '390'],
    });
    expect(deadlineFor(2026, 2, { ivaForms: false }).forms).toEqual(['130']);
    expect(deadlineFor(2026, 1).closes).toBe('2026-04-20');
  });
  it('lists upcoming deadlines and reminder days', () => {
    const up = upcomingDeadlines('2026-12-08', 2);
    expect(up.map((d) => `${d.year}Q${d.quarter}`)).toEqual(['2026Q4', '2027Q1']);
    expect(reminderDays(up[0], [10, 2], '2026-12-08')).toEqual(['2027-01-22', '2027-01-30']);
    expect(daysBetween('2026-12-08', '2027-02-01')).toBe(55);
  });
});

describe('cuota de autónomo 2026', () => {
  it('has 15 brackets that cover every income without gaps', () => {
    expect(TRAMOS_2026).toHaveLength(15);
    for (let i = 1; i < TRAMOS_2026.length; i++) expect(TRAMOS_2026[i].from).toBe((TRAMOS_2026[i - 1].to ?? 0) + 1);
  });
  it('prices the lowest bracket at the published minimum', () => {
    expect(cuotaFor(65359)).toBe(20588);
    expect(tramoFor(67000)).toMatchObject({ table: 'reducida', n: 1 });
    expect(tramoFor(116670)).toMatchObject({ table: 'general', n: 1 });
    expect(tramoFor(900000)).toMatchObject({ table: 'general', n: 12 });
  });
  it('projects the year and checks the cuota being paid', () => {
    // 6 months: 18,000 € income, 3,000 € expenses, paying 300 €/month.
    const r = checkCuota({ incomeYtd: 1800000, expensesYtd: 300000, monthsCounted: 6, simplified: true, cuotaPaid: 30000 });
    // Year: 36,000 − 6,000 − allowance 10% of (36,000 − 6,000 − 3,600) = 2,640 → 27,360 × 0.93 / 12 = 2,120.40 €
    expect(r.monthlyNet).toBe(212040);
    expect(r.tramo).toMatchObject({ table: 'general', n: 6 });
    expect(r.cuotaMin).toBe(cuotaFor(127451));
    expect(r.regularizacion).toBe((r.cuotaMin - 30000) * 12);
  });
});
