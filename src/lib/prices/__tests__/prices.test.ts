import type { BudgetData, LineItem } from '../../budget';
import { answerLink, observations, priceIndex, splitProduct } from '../index';
import { parseName, shopName, similarity } from '../products';

describe('parseName', () => {
  it('drops brand, case, accents and abbreviations, and reads the size', () => {
    expect(parseName('LECHE ENT. HACEND. 1L')).toEqual({ key: 'entera leche', label: 'Leche entera', size: { basis: 'l', amount: 1 } });
    expect(parseName('Leche entera Milbona 6x1L').key).toBe('entera leche');
    expect(parseName('Leche entera Milbona 6x1L').size).toEqual({ basis: 'l', amount: 6 });
    expect(parseName('LECHE SEMI DESNATADA').key).toBe('leche semidesnatada');
    expect(parseName('Yogur griego 4x125g').size).toEqual({ basis: 'kg', amount: 0.5 });
    expect(parseName('HUEVOS L X12').size).toEqual({ basis: 'each', amount: 12 });
    expect(parseName('Plátanos').key).toBe('platano');
    expect(parseName('Agua 1,5L').size).toEqual({ basis: 'l', amount: 1.5 });
    expect(parseName('Atún 3 x 80 g').size?.amount).toBeCloseTo(0.24);
  });
  it('scores near names', () => {
    expect(similarity('entera leche', 'entera leche')).toBe(1);
    expect(similarity('aceite oliva virgen', 'aceite extra oliva virgen')).toBe(0.75);
    expect(similarity('leche', 'pan')).toBe(0);
  });
  it('spells shops one way', () => {
    expect(shopName('MERCADONA, S.A.')).toBe('Mercadona');
    expect(shopName('DIA Retail')).toBe('Dia');
    expect(shopName('fruteria pepe')).toBe('Fruteria Pepe');
  });
});

const receipt = (
  id: string,
  shop: string,
  date: string,
  lines: { name: string; amount: number; qty?: number; kg?: number }[],
): LineItem => ({
  id,
  name: `Groceries · ${shop}`,
  amount: lines.reduce((t, l) => t + l.amount, 0),
  date,
  receipt: { shop, lines },
});

const data = (): BudgetData => ({
  version: 1,
  months: {
    '2026-12': {
      month: '2026-12',
      incomes: [],
      expenses: [],
      oneOffs: [
        receipt('m1', 'MERCADONA S.A.', '2026-12-06', [
          { name: 'Leche entera Hacendado 1L', amount: 594, qty: 6 },
          { name: 'Aceite oliva virgen extra 1L', amount: 795 },
          { name: 'Platano', amount: 169, kg: 0.85 },
          { name: 'Descuento', amount: -50 },
        ]),
        receipt('l1', 'Lidl', '2026-12-03', [
          { name: 'Leche entera Milbona 6x1L', amount: 534 },
          { name: 'Ac. oliva v. extra 1L', amount: 849 },
          { name: 'Platanos', amount: 190, kg: 1 },
        ]),
        receipt('d1', 'Dia', '2026-12-09', [{ name: 'LECHE ENT. 1L', amount: 105 }]),
      ],
    },
  },
});

describe('priceIndex', () => {
  const today = new Date('2026-12-10T12:00:00Z');

  it('turns receipt lines into prices per unit, leaving discounts out', () => {
    const obs = observations(data());
    expect(obs).toHaveLength(7);
    const milk = obs.find((o) => o.id === 'm1/0')!;
    expect(milk).toMatchObject({ shop: 'Mercadona', basis: 'l', units: 6, unit: 99 });
    expect(obs.find((o) => o.id === 'm1/2')).toMatchObject({ basis: 'kg', units: 0.85 });
  });

  it('groups the same product across shops and sorts shops cheapest first', () => {
    const idx = priceIndex(data(), [], today);
    const milk = idx.compared.find((p) => p.label === 'Leche entera')!;
    expect(milk.shops.map((s) => [s.shop, Math.round(s.unit)])).toEqual([
      ['Lidl', 89],
      ['Mercadona', 99],
      ['Dia', 105],
    ]);
    const banana = idx.compared.find((p) => p.label.startsWith('Platano'))!;
    expect(banana.shops[0].shop).toBe('Lidl'); // 1,90 €/kg vs 1,99 €/kg
  });

  it('asks about close names instead of guessing, and remembers the answer', () => {
    const idx = priceIndex(data(), [], today);
    const s = idx.suggestions.find((x) => /aceite/.test(x.a) && /aceite/.test(x.b));
    expect(s).toBeDefined();
    expect(idx.compared.some((p) => p.label.startsWith('Aceite'))).toBe(false);

    const yes = answerLink([], s!.a, s!.b, true);
    const after = priceIndex(data(), yes, today);
    expect(after.compared.find((p) => p.label.startsWith('Aceite'))!.shops.map((x) => x.shop)).toEqual(['Mercadona', 'Lidl']);
    expect(after.suggestions.some((x) => x.id === s!.id)).toBe(false);

    const no = answerLink([], s!.a, s!.b, false);
    expect(priceIndex(data(), no, today).suggestions.some((x) => x.id === s!.id)).toBe(false);
  });

  it('splits a grouped product', () => {
    const s = priceIndex(data(), [], today).suggestions.find((x) => /aceite/.test(x.a))!;
    const merged = priceIndex(data(), answerLink([], s.a, s.b, true), today);
    const oil = merged.compared.find((p) => p.label.startsWith('Aceite'))!;
    expect(oil.merged).toBe(true);
    const split = priceIndex(data(), splitProduct(answerLink([], s.a, s.b, true), oil), today);
    expect(split.compared.some((p) => p.label.startsWith('Aceite'))).toBe(false);
    expect(split.suggestions.some((x) => x.id === s.id)).toBe(false);
  });

  it('works out the monthly saving and ranks shops', () => {
    const idx = priceIndex(data(), [], today);
    // Milk: Mercadona 6 L at +0,10 = 60, Dia 1 L at +0,16 = 16; bananas: Mercadona 0,85 kg at +0,09 = 7,65
    expect(idx.monthlySaving).toBe(84);
    expect(idx.shops[0].shop).toBe('Lidl');
    expect(idx.shops[0].cheapestFor).toEqual(['Leche entera', expect.stringMatching(/^Platano/)]);
  });

  it('marks a price far from the usual one to check, and leaves it out', () => {
    const d = data();
    d.months['2026-12'].oneOffs.push(receipt('m2', 'Mercadona', '2026-12-08', [{ name: 'Leche entera 1L', amount: 1099 }]));
    const milk = priceIndex(d, [], today).compared.find((p) => p.label === 'Leche entera')!;
    expect(milk.obs.find((o) => o.id === 'm2/0')?.check).toBe(true);
    expect(Math.round(milk.shops.find((s) => s.shop === 'Mercadona')!.unit)).toBe(99);
  });
});
