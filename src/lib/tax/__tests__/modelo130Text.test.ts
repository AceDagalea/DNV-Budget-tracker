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

  it('reads the Tax Agency layout: dotted leaders, empty boxes and box numbers in the labels', () => {
    const r = modelo130FromLines([
      'NIF',
      'X0000000X (2) Ejercicio ... 2026 Período ... 1T',
      'Ingresos computables correspondientes al conjunto de las actividades ejercidas ........... 01 9.000,00',
      'Gastos ﬁscalmente deducibles correspondientes al conjunto de las actividades ejercidas ..... 02 1.000,00',
      'Rendimiento neto ( 01 – 02 ). Si se obtiene una cantidad negativa, consígnela con signo menos (–) .... 03 8.000,00',
      '20 por 100 del importe de la casilla 03 , si dicho importe es positivo. (Si la casilla 03 fuese negativa, consigne el número cero) .... 04 1.600,00',
      'De los trimestres anteriores: suma de los importes positivos de la casilla 07 menos la suma de los importes de la casilla 16 .... 05',
      'al período comprendido entre el primer día del año y el último día del trimestre .... 06',
      'Pago fraccionado previo del trimestre ( 04 – 05 – 06 ). Si se obtiene una cantidad negativa .... 07 1.600,00',
      'Suma de pagos fraccionados previos del trimestre ( 07 + 11 ) ... 12 1.600,00',
      'Diferencia ( 12 – 13 ) .... 14 1.600,00',
      'El 2 por 100 de 03 (máximo: 660,14 euros por trimestre) o el 2 por 100 de 08 (máximo: 660,14 euros anuales) .... 16',
      'Total ( 14 – 15 – 16 ) .... 17 1.600,00',
      'Resultado de la autoliquidación ( 17 – 18 ) .... 19 1.600,00',
      '(4) Importe del ingreso (casilla 19 ) ..........I 1.600,00 A deducir',
    ]);
    expect(r.year).toBe(2026);
    expect(r.quarter).toBe(1);
    expect(r.complementaria).toBe(false);
    expect(r.boxes).toMatchObject({ '01': 900000, '02': 100000, '03': 800000, '05': 0, '06': 0, '16': 0, '19': 160000 });
    expect(r.problems).toEqual([]);
  });

  it('explains when a PDF has no text', () => {
    expect(() => requireModelo130([''])).toThrow(/no text/);
  });

  it('refuses a document that is not a Modelo 130', () => {
    expect(() => requireModelo130(['Factura 2026', 'Total 12,00'])).toThrow(ScanError);
  });
});
