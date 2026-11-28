import { BudgetData, emptyData, upsertItem } from '../../budget';
import { blockers, defaultPeriod, defaultTaxSettings, quarterOf, totalsUpTo, trackQuarter } from '../tracker';

const settings = { ...defaultTaxSettings(), autonomoIncome: 'Ian', prevYear: { kind: 'amount' as const, amount: 3000000 } };

/** Ian earns €4,000/month as autónomo from Jan to Nov 2026; partner €2,000 (not counted). */
function year(): BudgetData {
  const d = emptyData();
  for (let m = 1; m <= 11; m++) {
    const key = `2026-${String(m).padStart(2, '0')}`;
    d.months[key] = {
      month: key,
      incomes: [
        { id: `i${m}`, name: 'Ian', amount: 400000 },
        { id: `w${m}`, name: 'Partner', amount: 200000 },
      ],
      expenses: [
        { id: `c${m}`, name: 'Cuota', amount: 30000, deductiblePercent: 100 },
        { id: `r${m}`, name: 'Rent', amount: 100000, deductiblePercent: 20 },
        { id: `g${m}`, name: 'Groceries', amount: 50000 },
      ],
      oneOffs: [],
    };
  }
  return upsertItem(d, '2026-11', 'oneOffs', { id: 'l', name: 'Laptop', amount: 120000, deductiblePercent: 100 });
}

describe('tax tracker', () => {
  it('counts only the autónomo income and the deductible part of expenses', () => {
    const t = totalsUpTo(year(), settings, 2026, '2026-03');
    expect(t.income).toBe(1200000);
    expect(t.expenses).toBe(3 * (30000 + 20000));
    expect(t.missing).toEqual([]);
  });

  it('includes one-off deductible expenses', () => {
    const t = totalsUpTo(year(), settings, 2026, '2026-11');
    expect(t.expenses).toBe(11 * 50000 + 120000);
  });

  it('estimates Q4 live, using months up to today and estimated earlier quarters', () => {
    const r = trackQuarter(year(), settings, 2026, 4, new Date(2026, 10, 28));
    expect(r.months).toHaveLength(11);
    expect(r.previousSources).toEqual(['estimated', 'estimated', 'estimated']);
    // Through November: income 44,000; expenses 6,700; base 37,300; Q4 allowance capped at 3,000
    expect(r.result.box01).toBe(4400000);
    expect(r.result.box02).toBe(670000 + 300000);
    // Earlier quarters each paid 20% of their cumulative profit increase
    const q3base = 3600000 - 450000; // through September
    const q3allow = Math.min(Math.round(q3base * 0.05), 200000);
    expect(r.result.box05).toBe(Math.round((q3base - q3allow) * 0.2));
    expect(r.result.box19).toBe(r.result.box04 - r.result.box05);
  });

  it('prefers filed figures for earlier quarters', () => {
    const s = { ...settings, filed: { 1: { box07: 100000, box15: 0, box16: 0, box19: 100000 } } };
    const r = trackQuarter(year(), s, 2026, 2, new Date(2026, 5, 15));
    expect(r.previousSources).toEqual(['filed']);
    expect(r.result.box05).toBe(100000);
  });

  it('reports months without data', () => {
    const d = upsertItem(emptyData(), '2026-02', 'incomes', { id: 'i', name: 'Ian', amount: 100000 });
    const r = trackQuarter(d, settings, 2026, 1, new Date(2026, 2, 10));
    expect(r.missingMonths).toEqual(['2026-01', '2026-03']);
  });

  it('applies La Palma 8% only from Q3', () => {
    const s = { ...settings, reducedRate: 'laPalma' as const };
    expect(trackQuarter(year(), s, 2026, 2, new Date(2026, 5, 1)).result.rate).toBe(0.2);
    expect(trackQuarter(year(), s, 2026, 3, new Date(2026, 8, 1)).result.rate).toBe(0.08);
  });

  it('treats an unsure previous-year profit as no reduction, and flags it', () => {
    const s = { ...settings, prevYear: { kind: 'unsure' as const } };
    const r = trackQuarter(year(), s, 2026, 1, new Date(2026, 2, 1));
    expect(r.result.box13).toBe(0);
    expect(r.prevYearUnsure).toBe(true);
  });

  it('lists blockers for unsupported cases', () => {
    expect(blockers(settings, 2026)).toEqual([]);
    expect(blockers({ ...settings, method: 'modulos' }, 2026)[0].title).toMatch(/Módulos/);
    expect(blockers({ ...settings, agricultural: 'unsure' }, 2026)).toHaveLength(1);
    expect(blockers(settings, 2027)[0].title).toMatch(/2027/);
    expect(blockers({ ...settings, autonomoIncome: undefined }, 2026)[0].title).toMatch(/autónomo income/);
  });

  it('picks the period to show', () => {
    expect(quarterOf('2026-11')).toBe(4);
    expect(defaultPeriod(new Date(2026, 10, 28))).toEqual({ year: 2026, quarter: 4 });
    expect(defaultPeriod(new Date(2027, 0, 15))).toEqual({ year: 2026, quarter: 4 });
    expect(defaultPeriod(new Date(2026, 4, 1))).toEqual({ year: 2026, quarter: 2 });
  });
});
