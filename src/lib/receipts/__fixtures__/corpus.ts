/**
 * Made-up receipts in the layouts Spanish shops print, for testing the free receipt reader.
 * No real purchases or personal details. Each one says what a person would expect to save.
 */
import type { OcrLine } from '../receiptText';

export type Sample = {
  name: string;
  rows: string[];
  expect: { shop: string; date?: string; total: number; count: number; some?: { name: string; amount: number }[] };
};

export const CORPUS: Sample[] = [
  {
    name: 'Mercadona',
    rows: [
      'MERCADONA, S.A. A-46103834',
      'C/ COLON 23',
      '46004 VALENCIA',
      'TELÉFONO: 963 000 000',
      '28/11/2026 18:42 OP: 1234567',
      'FACTURA SIMPLIFICADA: 2345-019-123456',
      'Descripción P. Unit Importe',
      '1 LECHE SEMI DESNATADA 0,92',
      '6 YOGUR GRIEGO 0,45 2,70',
      '1 PLATANO',
      '0,850 kg 1,99 €/kg 1,69',
      '1 ACEITE OLIVA VIRGEN EX 8,45',
      '2 PAN DE MOLDE 1,35 2,70',
      '1 BOLSA PLASTICO 0,15',
      'TOTAL (€) 16,61',
      'TARJETA BANCARIA 16,61',
      'IVA BASE IMPONIBLE (€) CUOTA (€)',
      '4% 6,00 0,24',
      '10% 8,96 0,90',
      '21% 0,42 0,09',
      'TOTAL 15,38 1,23',
      'SE ADMITEN DEVOLUCIONES CON TICKET',
    ],
    expect: {
      shop: 'Mercadona',
      date: '2026-11-28',
      total: 1661,
      count: 6,
      some: [
        { name: 'Yogur griego', amount: 270 },
        { name: 'Platano', amount: 169 },
        { name: 'Pan de molde', amount: 270 },
      ],
    },
  },
  {
    name: 'Lidl',
    rows: [
      'LIDL SUPERMERCADOS S.A.U.',
      'CIF A60195278',
      'Avda. de la Constitución 10',
      '28850 Torrejón de Ardoz',
      'EUR',
      'Leche entera 0,89 A',
      'Pan integral 1,29 A',
      'Yogur natural x4 1,58 A',
      '2 x 0,79',
      'Plátano',
      '0,742 kg x 1,49 EUR/kg 1,11 A',
      'Detergente líquido 4,99 C',
      'Descuento Lidl Plus -0,30',
      '-------------------------',
      'Total 9,56',
      'Entregado 20,00',
      'Cambio 10,44',
      'IVA% IVA Neto Bruto',
      'A 4% 0,19 4,58 4,77',
      'C 21% 0,83 3,96 4,79',
      '0123 004 123456/78 21.11.26 19:05',
    ],
    expect: {
      shop: 'Lidl',
      date: '2026-11-21',
      total: 956,
      count: 6,
      some: [
        { name: 'Yogur natural x4', amount: 158 },
        { name: 'Plátano', amount: 111 },
        { name: 'Descuento lidl plus', amount: -30 },
      ],
    },
  },
  {
    name: 'Carrefour',
    rows: [
      'Carrefour',
      'CENTROS COMERCIALES CARREFOUR S.A.',
      'NIF A28425270',
      'HIPERMERCADO ALCALA',
      'ARTICULO IMPORTE',
      'LECHE ENT. CARREFOUR 6X1L 5,34',
      'GALLETAS MARIA 2,50',
      '2 X 1,25',
      'TOMATE PERA KG',
      '1,230 KG X 1,89 EUR/KG 2,32',
      'CERVEZA MAHOU PACK 6 4,20',
      'DESCUENTO 2ª UD 50% -0,63',
      '================',
      'TOTAL A PAGAR 13,73',
      'TARJETA 13,73',
      'TOTAL AHORRO 0,63',
      'Fecha: 14/11/2026 Hora: 12:10',
    ],
    expect: {
      shop: 'Carrefour',
      date: '2026-11-14',
      total: 1373,
      count: 5,
      some: [
        { name: 'Leche ent. carrefour 6x1l', amount: 534 },
        { name: 'Tomate pera kg', amount: 232 },
        { name: 'Descuento 2ª ud 50%', amount: -63 },
      ],
    },
  },
  {
    name: 'Dia',
    rows: [
      'DIA RETAIL ESPAÑA S.A.U.',
      'Tienda 12345',
      'C/ Mayor 4 Madrid',
      '2 X LECHE DIA 0,85 1,70 B',
      'ACEITE GIRASOL 1L 1,99 B',
      'HUEVOS M 12 UDS 2,45 A',
      'CUPON CLUB DIA -0,50',
      'TOTAL COMPRA 5,64',
      'PAGO CON TARJETA 5,64',
      'BASE IVA CUOTA',
      '4,50 10% 0,45',
      '07-11-2026 10:31',
    ],
    expect: { shop: 'Dia', date: '2026-11-07', total: 564, count: 4, some: [{ name: 'Leche dia', amount: 170 }] },
  },
  {
    name: 'Alcampo',
    rows: [
      'ALCAMPO S.A.',
      'CTRA. DE BURGOS KM 12',
      'TICKET 0045 CAJA 12',
      'DESCRIPCION CANT PRECIO IMPORTE',
      'CAFE MOLIDO NATURAL 1 3,45 3,45',
      'AGUA MINERAL 1,5L 6 0,32 1,92',
      'ARROZ REDONDO 1KG 1 1,15 1,15',
      'PAPEL HIGIENICO 12R 1 4,85 4,85',
      'TOTAL 11,37',
      'VISA 11,37',
      '03/10/2026 17:45',
    ],
    expect: {
      shop: 'Alcampo',
      date: '2026-10-03',
      total: 1137,
      count: 4,
      some: [{ name: 'Agua mineral 1,5l', amount: 192 }],
    },
  },
  {
    name: 'Consum',
    rows: [
      'CONSUM S.COOP.V.',
      'F57422826',
      'AV. ALAMEDA 7 VALENCIA',
      '25/11/2026 09:12',
      'MANZANA GOLDEN',
      '1,124 kg x 2,29 €/kg 2,57',
      'QUESO TIERNO 3,95',
      'PATATAS 3KG 2,99',
      'DTO. MUNDO CONSUM -0,40',
      'IMPORTE TOTAL 9,11',
      'CONTACTLESS 9,11',
    ],
    expect: { shop: 'Consum', date: '2026-11-25', total: 911, count: 4, some: [{ name: 'Manzana golden', amount: 257 }] },
  },
  {
    name: 'Corner shop with dot decimals and no IVA table',
    rows: ['FRUTERIA LA HUERTA', 'C/ San Vicente 8', '12/11/26', 'Naranjas 3.20', 'Limones 1.10', 'Aguacates 2.85', 'TOTAL 7.15 €', 'EFECTIVO 10.00', 'CAMBIO 2.85'],
    expect: { shop: 'Fruteria la huerta', date: '2026-11-12', total: 715, count: 3 },
  },
  {
    name: 'Total printed on the row below its label',
    rows: ['Eroski', 'CIF F20033361', '20/11/2026', 'PASTA ESPAGUETI 0,99', 'TOMATE FRITO 1,15', 'ATUN CLARO PACK 3 3,49', 'TOTAL', '5,63', 'TARJETA 5,63'],
    expect: { shop: 'Eroski', date: '2026-11-20', total: 563, count: 3 },
  },
];

/**
 * Lay a sample out the way ML Kit returns it: the price column as separate blocks to the right,
 * the photo maybe tilted, and maybe with the usual OCR slips.
 */
export function asOcr(rows: string[], opts: { tilt?: number; noise?: boolean } = {}): OcrLine[] {
  const tilt = opts.tilt ?? 0;
  const names: OcrLine[] = [];
  const prices: OcrLine[] = [];
  rows.forEach((row, i) => {
    const y = 40 + i * 32;
    const m = /^(.*?)\s+(-?\d{1,4}(?:[.,]\d{3})*[.,]\d{2}(?:\s*(?:€|[A-C]))?)$/.exec(row);
    const left = m && m[1].trim() ? m[1] : row;
    const price = m && m[1].trim() ? m[2] : null;
    const noisy = (t: string) => (opts.noise ? t.replace(/0(?=,\d)/g, 'O').replace(/,(\d)(\d)$/, ', $1$2') : t);
    // Each word sits a little higher or lower along a tilted row, as ML Kit's word frames show.
    let x = 20;
    const elements = left.split(' ').map((w) => {
      const e = { text: w, frame: { left: x, top: y + tilt * x, right: x + w.length * 9, bottom: y + 22 + tilt * x } };
      x += (w.length + 1) * 9;
      return e;
    });
    const tops = elements.map((e) => e.frame.top);
    const frame = { left: 20, top: Math.min(...tops), right: x - 9, bottom: Math.max(...tops) + 22 };
    names.push({ text: left, frame, elements });
    if (price) {
      const x = 520;
      prices.push({ text: noisy(price), frame: { left: x, top: y + tilt * x, right: x + 70, bottom: y + 22 + tilt * x } });
    }
  });
  return [...names, ...prices];
}
