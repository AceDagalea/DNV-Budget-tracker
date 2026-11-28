import { ScanError } from '../../scan/common';
import { modelo130FromLines, requireModelo130 } from '../modelo130Text';

const LINES = [
  'Modelo 130 Ejercicio 2026 Período 2T',
  'Ingresos computables [01] 18.000,00',
  'Gastos fiscalmente deducibles [02] 3.750,00',
  'Rendimiento neto [03] 14.250,00',
  '20% del importe [04] 2.850,00',
  'Pagos anteriores [05] 1.300,00 Retenciones [06] 0,00',
  'Pago fraccionado previo [07] 1.550,00',
  '[12] 1.550,00 [14] 1.550,00 [17] 1.550,00',
  'Resultado de la declaración 19 1.550,00',
];

describe('modelo130FromLines', () => {
  it('reads boxes from photo-style lines, including several on one row', () => {
    const r = modelo130FromLines(LINES);
    expect(r.year).toBe(2026);
    expect(r.quarter).toBe(2);
    expect(r.boxes['01']).toBe(1800000);
    expect(r.boxes['05']).toBe(130000);
    expect(r.boxes['06']).toBe(0);
    expect(r.boxes['19']).toBe(155000);
    expect(r.found).toEqual(expect.arrayContaining(['01', '02', '03', '04', '05', '06', '07', '12', '14', '17', '19']));
    expect(r.problems).toEqual([]);
  });

  it('explains when a PDF has no text', () => {
    expect(() => requireModelo130([''])).toThrow(/no text/);
  });

  it('refuses a document that is not a Modelo 130', () => {
    expect(() => requireModelo130(['Factura 2026', 'Total 12,00'])).toThrow(ScanError);
  });
});
