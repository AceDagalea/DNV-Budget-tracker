import { tr } from '../i18n';
import type { InvoiceType, IvaTreatment } from '../lib/invoices/types';

export const treatmentLabel = (t: IvaTreatment): string =>
  ({
    standard: tr('With IVA'),
    exempt: tr('Exempt (art. 20)'),
    euServices: tr('EU business, services'),
    nonEuServices: tr('Outside the EU, services'),
    reverseCharge: tr('Reverse charge in Spain'),
    euGoods: tr('EU business, goods'),
    exportGoods: tr('Export of goods'),
  })[t];

export const treatmentHelp = (t: IvaTreatment): string =>
  ({
    standard: tr('IVA is added at the rate on each line.'),
    exempt: tr('Only for activities exempt under article 20 (e.g. health care, regulated teaching). No IVA, and you can’t deduct IVA on costs.'),
    euServices: tr('Services to a VAT-registered business in another EU country: no Spanish IVA, the client accounts for it. Declare it on Modelo 349 too.'),
    nonEuServices: tr('Services to a client outside the EU are generally not subject to Spanish IVA.'),
    reverseCharge: tr('The client pays the IVA, e.g. some building work between businesses.'),
    euGoods: tr('Goods sent to a VAT-registered business in another EU country: exempt. Declare it on Modelo 349 too.'),
    exportGoods: tr('Goods shipped outside the EU: exempt.'),
  })[t];

export const typeLabel = (t: InvoiceType): string =>
  ({ F1: tr('Invoice'), F2: tr('Simplified invoice'), R1: tr('Corrective invoice'), R4: tr('Corrective invoice') })[t];
