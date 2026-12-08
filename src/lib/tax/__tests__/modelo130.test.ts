import { FiledQuarter, Modelo130Input, computeModelo130, filingWindow, minoracion } from '../modelo130';

const filed = (box07: number, box19 = box07, box15 = 0, box16 = 0): FiledQuarter => ({ box07, box19, box15, box16 });

const base = (over: Partial<Modelo130Input>): Modelo130Input => ({
  year: 2026,
  quarter: 1,
  income: 0,
  expenses: 0,
  retenciones: 0,
  simplified: true,
  art26Reduction: false,
  prevYearNetIncome: 3000000,
  reducedRate: false,
  previous: [],
  ...over,
});

describe('Modelo 130 2026', () => {
  it('normal profit, Q1: 5% allowance and 20%', () => {
    const r = computeModelo130(base({ income: 1000000, expenses: 200000 }));
    expect(r.allowance).toBe(40000); // 5% of 8,000
    expect(r.box02).toBe(240000);
    expect(r.box03).toBe(760000);
    expect(r.box04).toBe(152000);
    expect(r.box19).toBe(152000);
    expect(r.toPay).toBe(152000);
  });

  it('Q4 uses 10% capped at €3,000 (RDL 43/2026): worked example from the spec', () => {
    // income 40,000, expenses 5,000, Q1–Q3 paid 4,500 in total
    const r = computeModelo130(
      base({ quarter: 4, income: 4000000, expenses: 500000, previous: [filed(150000), filed(150000), filed(150000)] }),
    );
    expect(r.allowance).toBe(300000); // 10% of 35,000 = 3,500, capped at 3,000
    expect(r.box03).toBe(3200000);
    expect(r.box04).toBe(640000);
    expect(r.box05).toBe(450000);
    expect(r.box19).toBe(190000);
  });

  it('caps the Q1–Q3 allowance at €2,000', () => {
    const r = computeModelo130(base({ quarter: 3, income: 6000000, previous: [filed(0), filed(0)] }));
    expect(r.allowance).toBe(200000);
  });

  it('gives no allowance on a loss, and box 04 is 0', () => {
    const r = computeModelo130(base({ income: 100000, expenses: 300000 }));
    expect(r.allowance).toBe(0);
    expect(r.box03).toBe(-200000);
    expect(r.box04).toBe(0);
    expect(r.box19).toBe(0);
  });

  it('gives no allowance in normal method or with the art. 26 reduction', () => {
    expect(computeModelo130(base({ income: 1000000, simplified: false })).allowance).toBe(0);
    expect(computeModelo130(base({ income: 1000000, art26Reduction: true })).allowance).toBe(0);
  });

  it('retenciones above the 20% make box 07 negative, and it is not carried into box 05', () => {
    const q1 = computeModelo130(base({ income: 1000000, simplified: false, retenciones: 300000 }));
    expect(q1.box07).toBe(-100000);
    expect(q1.box12).toBe(0);
    const q2 = computeModelo130(
      base({ quarter: 2, income: 2000000, simplified: false, retenciones: 300000, previous: [filed(q1.box07, q1.box19)] }),
    );
    expect(q2.box05).toBe(0);
  });

  it('box 13 can make box 19 negative, which is deducted once in a later quarter', () => {
    const q1 = computeModelo130(base({ income: 30000, simplified: false, prevYearNetIncome: 800000 }));
    expect(q1.box04).toBe(6000);
    expect(q1.box13).toBe(10000);
    expect(q1.box19).toBe(-4000);
    expect(q1.toDeductLater).toBe(4000);

    const q2 = computeModelo130(
      base({ quarter: 2, income: 500000, simplified: false, prevYearNetIncome: 800000, previous: [filed(6000, -4000)] }),
    );
    // 20% of 5,000 = 1,000; minus box 05 60; minus box 13 100; minus 40 carried
    expect(q2.box05).toBe(6000);
    expect(q2.box14).toBe(100000 - 6000 - 10000);
    expect(q2.box15).toBe(4000);
    expect(q2.box19).toBe(100000 - 6000 - 10000 - 4000);

    // Q3: the negative was already used in Q2's box 15
    const q3 = computeModelo130(
      base({
        quarter: 3,
        income: 800000,
        simplified: false,
        prevYearNetIncome: 800000,
        previous: [filed(6000, -4000), filed(q2.box07, q2.box19, q2.box15)],
      }),
    );
    expect(q3.box15).toBe(0);
  });

  it('box 15 never exceeds box 14', () => {
    const r = computeModelo130(
      base({ quarter: 2, income: 60000, simplified: false, prevYearNetIncome: 2000000, previous: [filed(0, -50000)] }),
    );
    expect(r.box14).toBe(12000);
    expect(r.box15).toBe(12000);
    expect(r.box19).toBe(0);
  });

  it('a negative Q4 result is not carried forward', () => {
    const r = computeModelo130(
      base({ quarter: 4, income: 30000, simplified: false, prevYearNetIncome: 500000, previous: [filed(0), filed(0), filed(0)] }),
    );
    expect(r.box19).toBeLessThan(0);
    expect(r.toPay).toBe(0);
    expect(r.toDeductLater).toBe(0);
  });

  it('box 13 thresholds, and zero with no activity last year', () => {
    expect(minoracion(900000)).toBe(10000);
    expect(minoracion(900001)).toBe(7500);
    expect(minoracion(1000000)).toBe(7500);
    expect(minoracion(1100000)).toBe(5000);
    expect(minoracion(1200000)).toBe(2500);
    expect(minoracion(1200001)).toBe(0);
    expect(minoracion(-50000)).toBe(10000);
    expect(minoracion(null)).toBe(0);
  });

  it('applies the 8% rate when entitled', () => {
    const r = computeModelo130(base({ income: 1000000, simplified: false, reducedRate: true }));
    expect(r.rate).toBe(0.08);
    expect(r.box04).toBe(80000);
  });

  it('subtracts box 18 for a complementaria', () => {
    const r = computeModelo130(base({ income: 1000000, simplified: false, previouslyPaid: 150000 }));
    expect(r.box19).toBe(50000);
  });

  it('rounds to the cent', () => {
    const r = computeModelo130(base({ income: 33333, simplified: false }));
    expect(r.box04).toBe(6667); // 20% of 333.33 = 66.666
  });

  it('rejects other years and missing earlier quarters', () => {
    expect(() => computeModelo130(base({ year: 2027 }))).toThrow();
    expect(() => computeModelo130(base({ quarter: 3, previous: [filed(0)] }))).toThrow();
  });

  it('knows the filing windows', () => {
    expect(filingWindow(2026, 3)).toBe('1–20 October 2026');
    expect(filingWindow(2026, 4)).toBe('1–30 January 2027');
  });
});
