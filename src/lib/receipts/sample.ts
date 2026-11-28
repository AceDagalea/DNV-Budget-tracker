import type { ScannedReceipt } from './receipt';

/** A made-up supermarket receipt, so the review screen can be tried without a scanner set up. */
export const SAMPLE_RECEIPT: ScannedReceipt = {
  shop: 'Mercadona',
  date: new Date().toISOString().slice(0, 10),
  total: 4187,
  lines: [
    { name: 'Leche semidesnatada 6x1L', amount: 534 },
    { name: 'Pan de molde integral', amount: 145 },
    { name: 'Huevos frescos L x12', amount: 289 },
    { name: 'Tomate rama', amount: 312 },
    { name: 'Pechuga de pollo', amount: 698 },
    { name: 'Aceite de oliva virgen extra 1L', amount: 925 },
    { name: 'Yogur natural x8', amount: 210 },
    { name: 'Plátano de Canarias', amount: 276 },
    { name: 'Detergente líquido', amount: 650 },
    { name: 'Café molido natural', amount: 298 },
    { name: 'Descuento cupón', amount: -150 },
  ],
};
