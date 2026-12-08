/**
 * Worked examples from the 2026 tax audit. Every expected figure is worked out by hand from the
 * official rules cited next to it, not from the app's own output.
 *
 * - AEAT, Modelo 130 instructions (page updated 11 Sep 2026), section I boxes 01–19.
 * - AEAT news 25 Nov 2026 on Real Decreto-ley 43/2026: hard-to-justify expenses 10%, max €3,000,
 *   for 2026, applied from the Q4 2026 pago fraccionado.
 * - AEAT, Modelo 303 instructions 2026: box 59 holds intra-EU supplies of goods and services.
 * - Orden PJC/297/2026 (BOE-A-2026-7296): RETA brackets and rates for 2026.
 */
import { BudgetData, emptyData } from '../../budget';
import { checkCuota, cuotaFor, tramoFor } from '../cuota';
import { irpfExpense } from '../iva';
import { computeModelo130 } from '../modelo130';
import { TaxSettings, blockers, defaultTaxSettings, trackQuarter, typedRetencionesShare } from '../tracker';

const e = (euros: number) => Math.round(euros * 100);

/** Autónomo income of `perMonth` euros in each listed month, no expenses. */
function income(perMonth: number, months: number[]): BudgetData {
  const d = emptyData();
  for (const m of months) {
    const key = `2026-${String(m).padStart(2, '0')}`;
    d.months[key] = { month: key, incomes: [{ id: `i${m}`, name: 'Me', amount: e(perMonth) }], expenses: [], oneOffs: [] };
  }
  return d;
}

const settings = (over: Partial<TaxSettings> = {}): TaxSettings => ({
  ...defaultTaxSettings(),
  autonomoIncome: 'Me',
  prevYear: { kind: 'amount', amount: e(30000) }, // over €12,000: no box 13 reduction
  ...over,
});

const endOf = (month: number) => new Date(2026, month - 1, 28);

describe('box 13 (minoración, art. 110.3.c RIRPF)', () => {
  it('no activity last year counts as 0 €, so the full €100 applies', () => {
    // AEAT box 13: "se considerará que la cuantía de los rendimientos netos del ejercicio anterior son cero".
    // Q1: income 3,000, expenses 0 → allowance 5% = 150 → box 03 2,850 → box 04 570 → minus 100 = 470.
    const r = trackQuarter(income(1000, [1, 2, 3]), settings({ prevYear: { kind: 'none' } }), 2026, 1, endOf(3)).result;
    expect(r.box04).toBe(e(570));
    expect(r.box13).toBe(e(100));
    expect(r.box19).toBe(e(470));
  });

  it('unknown last year applies no reduction (errs towards paying more)', () => {
    const r = trackQuarter(income(1000, [1, 2, 3]), settings({ prevYear: { kind: 'unsure' } }), 2026, 1, endOf(3)).result;
    expect(r.box13).toBe(0);
    expect(r.box19).toBe(e(570));
  });

  it('box 14 keeps its minus sign and a negative box 19 carries to later quarters', () => {
    // Income 300: allowance 15, box 03 285, box 04 57, box 13 100 → box 14 = −43.
    const r = computeModelo130({
      year: 2026,
      quarter: 1,
      income: e(300),
      expenses: 0,
      retenciones: 0,
      simplified: true,
      art26Reduction: false,
      prevYearNetIncome: 0,
      reducedRate: false,
      previous: [],
    });
    expect(r.box14).toBe(e(-43));
    expect(r.box19).toBe(e(-43));
    expect(r.toPay).toBe(0);
    expect(r.toDeductLater).toBe(e(43));
  });
});

describe('starting mid-year', () => {
  // Registered in July: €4,000 a month from July. Income before that (a salaried job) isn't activity income.
  const d = (() => {
    const x = income(4000, [7, 8, 9, 10, 11]);
    for (const m of [1, 2, 3, 4, 5, 6]) {
      const key = `2026-0${m}`;
      x.months[key] = { month: key, incomes: [{ id: `s${m}`, name: 'Me', amount: e(2500) }], expenses: [], oneOffs: [] };
    }
    return x;
  })();
  const s = settings({ startedAfterQ1: 'yes', startQuarter: 3, prevYear: { kind: 'none' } });

  it('is no longer blocked once the start quarter is chosen', () => {
    expect(blockers(settings({ startedAfterQ1: 'yes' }), 2026).map((b) => b.title)).toContain('Which quarter did you start in?');
    expect(blockers(s, 2026)).toEqual([]);
  });

  it('quarters before the start have nothing to file', () => {
    const t = trackQuarter(d, s, 2026, 2, endOf(6));
    expect(t.beforeStart).toBe(true);
    expect(t.result.toPay).toBe(0);
  });

  it('the first quarter counts only months from the start, with the €100 reduction', () => {
    // Q3: 12,000 − 5% (600) = 11,400 → 20% = 2,280 → minus 100 = 2,180.
    const t = trackQuarter(d, s, 2026, 3, endOf(9));
    expect(t.income).toBe(e(12000));
    expect(t.missingMonths).toEqual([]);
    expect(t.previousSources).toEqual(['notRegistered', 'notRegistered']);
    expect(t.result.box19).toBe(e(2180));
  });

  it('earlier unregistered quarters add no negative amounts to offset', () => {
    // Q4 through November: 20,000; allowance 10% (RDL 43/2026) = 2,000 → 18,000 → 3,600;
    // box 05 = Q3's 2,280 − 0 retenciones; minus 100 → 1,220.
    const t = trackQuarter(d, s, 2026, 4, endOf(11));
    expect(t.result.box05).toBe(e(2280));
    expect(t.result.box15).toBe(0);
    expect(t.result.box19).toBe(e(1220));
  });
});

describe('retenciones typed in as one year-to-date total', () => {
  it('are shared over earlier estimated quarters instead of being counted twice', () => {
    // €4,000 a month, all invoiced to Spanish businesses with 15% retención; Q2 typed total 3,600.
    // Q1: 12,000 − 600 = 11,400 → 2,280 − 1,800 = 480 (box 07).
    // Q2: 24,000 − 1,200 = 22,800 → 4,560 − 480 (box 05) − 3,600 (box 06) = 480.
    const t = trackQuarter(income(4000, [1, 2, 3, 4, 5, 6]), settings({ retenciones: e(3600) }), 2026, 2, endOf(6));
    expect(t.result.box05).toBe(e(480));
    expect(t.result.box19).toBe(e(480));
  });

  it('share in proportion to income', () => {
    expect(typedRetencionesShare(e(3600), e(12000), e(24000))).toBe(e(1800));
    expect(typedRetencionesShare(0, e(12000), e(24000))).toBe(0);
    expect(typedRetencionesShare(e(100), e(500), 0)).toBe(0);
  });
});

describe('8% rate (Ceuta, Melilla; La Palma only Q3–Q4 2026)', () => {
  it('La Palma: Q1–Q2 at 20%, Q3 at 8% on the cumulative profit', () => {
    // Q1: 10,000 − 500 = 9,500 → 1,900. Q2: 20,000 − 1,000 = 19,000 → 3,800 − 1,900 = 1,900.
    // Q3: 30,000 − 1,500 = 28,500 → 8% = 2,280 − 3,800 = −1,520 → box 12 is 0.
    const d = income(10000 / 3, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const s = settings({ reducedRate: 'laPalma' });
    const q2 = trackQuarter(d, s, 2026, 2, endOf(6)).result;
    const q3 = trackQuarter(d, s, 2026, 3, endOf(9)).result;
    expect(q2.rate).toBe(0.2);
    expect(q2.box19).toBe(e(1900));
    expect(q3.rate).toBe(0.08);
    expect(q3.box04).toBe(e(2280));
    expect(q3.box07).toBe(e(-1520));
    expect(q3.toPay).toBe(0);
  });
});

describe('cases the app refuses', () => {
  it('País Vasco and Navarra (foral treasuries)', () => {
    expect(blockers(settings({ foral: 'yes' }), 2026).map((b) => b.title)).toContain('País Vasco and Navarra aren’t supported');
    expect(blockers(settings({ foral: 'unsure' }), 2026)).toHaveLength(1);
  });
  it('módulos, agricultural activity and other years', () => {
    expect(blockers(settings({ method: 'modulos' }), 2026)).toHaveLength(1);
    expect(blockers(settings({ agricultural: 'yes' }), 2026)).toHaveLength(1);
    expect(blockers(settings(), 2027)).toHaveLength(1);
  });
});

describe('IGIC / IPSI (Canarias, Ceuta, Melilla)', () => {
  it('only the base of a cost counts for income tax, as with IVA', () => {
    const item = { id: 'x', name: 'Laptop', amount: e(1070), deductiblePercent: 100, ivaRate: 7 };
    expect(irpfExpense(item, 'igicIpsi')).toBe(e(1000));
  });
});

describe('cuota de autónomo 2026 (Orden PJC/297/2026)', () => {
  it('worked example: €36,000 income, €6,000 costs, €300 a month cuota', () => {
    // IRPF net = 36,000 − 6,000 − 3,600 = 26,400; 10% allowance (RDL 43/2026) = 2,640.
    // Seguridad Social adds the cuota back: 36,000 − 6,000 − 2,640 = 27,360; minus 7% = 25,444.80;
    // ÷ 12 = 2,120.40 a month → general bracket 6 (2,030.01–2,330), minimum base 1,274.51.
    const r = checkCuota({ incomeYtd: e(36000), expensesYtd: e(6000), monthsCounted: 12, simplified: true, cuotaPaid: e(300) });
    expect(r.monthlyNet).toBe(e(2120.4));
    expect(r.tramo).toMatchObject({ table: 'general', n: 6 });
    // 31.50% of 1,274.51 = 401.47.
    expect(r.cuotaMin).toBe(e(401.47));
    expect(cuotaFor(e(1274.51))).toBe(e(401.47));
    expect(r.regularizacion).toBe((e(401.47) - e(300)) * 12);
  });

  it('bracket edges: 1,166.69 is reduced 3, 1,166.70 is general 1, over 6,000 is general 12', () => {
    expect(tramoFor(e(670))).toMatchObject({ table: 'reducida', n: 1 });
    expect(tramoFor(e(670.01))).toMatchObject({ table: 'reducida', n: 2 });
    expect(tramoFor(e(1166.69))).toMatchObject({ table: 'reducida', n: 3 });
    expect(tramoFor(e(1166.7))).toMatchObject({ table: 'general', n: 1 });
    expect(tramoFor(e(6000))).toMatchObject({ table: 'general', n: 11 });
    expect(tramoFor(e(6000.01))).toMatchObject({ table: 'general', n: 12 });
  });
});
