import { OcrLine, receiptFromLines, rowsOf } from '../receiptText';
import { ScanError } from '../../scan/common';

/** Lay text out the way a receipt prints it: one row per entry, columns at x offsets. */
const at = (rows: (string | [string, string])[]): OcrLine[] => {
  const out: OcrLine[] = [];
  // Names first, then prices, like ML Kit returning the two columns as separate blocks.
  rows.forEach((r, i) => {
    const top = 20 + i * 30;
    const name = typeof r === 'string' ? r : r[0];
    if (name) out.push({ text: name, frame: { left: 10, top, right: 300, bottom: top + 20 } });
  });
  rows.forEach((r, i) => {
    const top = 21 + i * 30;
    if (typeof r !== 'string') out.push({ text: r[1], frame: { left: 400, top, right: 480, bottom: top + 20 } });
  });
  return out;
};

const MERCADONA = at([
  'MERCADONA, S.A.',
  'C/ MAYOR 12, 46001 VALENCIA',
  'TELEFONO: 963 000 000',
  '28/11/2026 18:42  OP: 123456',
  'FACTURA SIMPLIFICADA: 2345-019-123456',
  ['1 LECHE ENTERA', '0,95'],
  ['2 PAN DE MOLDE 1,35', '2,70'],
  'PLATANO',
  ['0,850 kg 1,99 €/kg', '1,69'],
  ['1 ACEITE OLIVA VIRGEN', '8,45'],
  ['DESCUENTO OFERTA', '-1,00'],
  ['TOTAL (€)', '12,79'],
  ['TARJETA BANCARIA', '12,79'],
  ['IVA 10% BASE 10,50', '1,05'],
]);

describe('receiptFromLines', () => {
  it('rebuilds printed rows from separate name and price blocks', () => {
    expect(rowsOf(MERCADONA)).toContain('1 LECHE ENTERA 0,95');
    expect(rowsOf(MERCADONA)).toContain('TOTAL (€) 12,79');
  });

  it('reads the shop, date, total and items', () => {
    const r = receiptFromLines(MERCADONA);
    expect(r.shop).toBe('Mercadona');
    expect(r.date).toBe('2026-11-28');
    expect(r.total).toBe(1279);
    expect(r.lines).toEqual([
      { name: 'Leche entera', amount: 95 },
      { name: 'Pan de molde', amount: 270, qty: 2 },
      { name: 'Platano', amount: 169, kg: 0.85 },
      { name: 'Aceite oliva virgen', amount: 845 },
      { name: 'Descuento oferta', amount: -100 },
    ]);
    expect(r.lines.reduce((t, l) => t + l.amount, 0)).toBe(r.total);
  });

  it('keeps a quantity only when it multiplies out to the price', () => {
    const r = receiptFromLines(['Dia', '3 AGUA 0,40 1,30', '2 LECHE 0,90 1,80', 'TOTAL 3,10'].map((text) => ({ text })));
    expect(r.lines).toEqual([
      { name: 'Agua', amount: 130 },
      { name: 'Leche', amount: 180, qty: 2 },
    ]);
  });

  it('works on plain lines with no positions', () => {
    const r = receiptFromLines(
      ['LIDL', 'Fecha 03-11-26', 'Yogur natural 1,29 A', 'Huevos L 12 uds 2,49 A', 'Cupón -0,50', 'Total 3,28', 'Entregado 5,00', 'Cambio 1,72'].map((text) => ({ text })),
    );
    expect(r.shop).toBe('Lidl');
    expect(r.date).toBe('2026-11-03');
    expect(r.total).toBe(328);
    expect(r.lines.map((l) => l.amount)).toEqual([129, 249, -50]);
  });

  it('adds the lines up when no total is printed', () => {
    const r = receiptFromLines([{ text: 'Fruteria Pepe' }, { text: 'Naranjas 3,20' }, { text: 'Limones 1,10' }]);
    expect(r.shop).toBe('Fruteria pepe');
    expect(r.total).toBe(430);
  });

  it('fails clearly on a photo with no receipt', () => {
    expect(() => receiptFromLines([])).toThrow(ScanError);
    expect(() => receiptFromLines([{ text: 'Hello there' }, { text: 'A cat' }])).toThrow(/doesn't look like a receipt/);
  });
});
