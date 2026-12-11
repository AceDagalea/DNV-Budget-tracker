import { cleanOcr, receiptFromLines } from '../receiptText';
import { CORPUS, asOcr } from '../__fixtures__/corpus';

const TODAY = new Date(2026, 10, 28);
const sum = (ls: { amount: number }[]) => ls.reduce((t, l) => t + l.amount, 0);

describe.each(CORPUS)('$name', (sample) => {
  const check = (r: ReturnType<typeof receiptFromLines>) => {
    expect(r.shop).toBe(sample.expect.shop);
    if (sample.expect.date) expect(r.date).toBe(sample.expect.date);
    expect(r.total).toBe(sample.expect.total);
    expect(r.lines).toHaveLength(sample.expect.count);
    expect(sum(r.lines)).toBe(r.total);
    for (const item of sample.expect.some ?? []) expect(r.lines).toContainEqual(expect.objectContaining(item));
    // Everything adds up, so only an unknown shop is worth a second look.
    expect(r.unsure?.filter((f) => f !== 'shop')).toEqual([]);
  };

  it('reads plain lines', () => check(receiptFromLines(sample.rows.map((text) => ({ text })), TODAY)));
  it('reads split name and price columns', () => check(receiptFromLines(asOcr(sample.rows), TODAY)));
  it('reads a tilted photo', () => check(receiptFromLines(asOcr(sample.rows, { tilt: 0.04 }), TODAY)));
  it('reads through OCR slips', () => check(receiptFromLines(asOcr(sample.rows, { noise: true, tilt: -0.03 }), TODAY)));
});

describe('confidence', () => {
  it('flags the total and lines when they do not add up', () => {
    const rows = CORPUS[0].rows.filter((r) => !r.startsWith('1 BOLSA'));
    const r = receiptFromLines(rows.map((text) => ({ text })), TODAY);
    expect(r.unsure).toEqual(expect.arrayContaining(['lines']));
    expect(r.total).toBe(1661);
  });

  it('flags a date in the future or missing', () => {
    const r = receiptFromLines(['Lidl', 'Pan 1,00', 'Total 1,00', '01/02/2031'].map((text) => ({ text })), TODAY);
    expect(r.unsure).toContain('date');
    const s = receiptFromLines(['Lidl', 'Pan 1,00', 'Total 1,00'].map((text) => ({ text })), TODAY);
    expect(s.unsure).toContain('date');
  });

  it('flags an unknown shop name', () => {
    const r = receiptFromLines(['Bar Pepe', 'Café 1,20', 'Total 1,20', '01/11/2026'].map((text) => ({ text })), TODAY);
    expect(r.shop).toBe('Bar pepe');
    expect(r.unsure).toEqual(['shop']);
  });

  it('prefers the total that the items add up to', () => {
    const r = receiptFromLines(['Dia', 'Agua 0,50', 'Pan 0,70', 'Importe 3,00', 'Total compra 1,20'].map((text) => ({ text })), TODAY);
    expect(r.total).toBe(120);
  });
});

describe('cleanOcr', () => {
  it('fixes O and l inside numbers and spaces around the comma', () => {
    expect(cleanOcr('LECHE 1,O5')).toBe('LECHE 1,05');
    expect(cleanOcr('PAN l,35')).toBe('PAN 1,35');
    expect(cleanOcr('TOTAL 12, 79')).toBe('TOTAL 12,79');
    expect(cleanOcr('TOTAL 12 ,79€')).toBe('TOTAL 12,79 €');
    expect(cleanOcr('OLIVA 2,00')).toBe('OLIVA 2,00');
    expect(cleanOcr('Bonito, 12 latas')).toBe('Bonito, 12 latas');
  });
});
