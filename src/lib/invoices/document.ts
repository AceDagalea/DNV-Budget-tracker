/**
 * The printable invoice (HTML for expo-print). Content follows RD 1619/2012 art. 6: number and
 * series, issue date, operation date when different, issuer and client names, tax ids and
 * addresses, description, base, rate and IVA per rate, total, legal mention when there is no IVA,
 * rectified invoice for rectifying invoices. Issued invoices also carry the AEAT QR code.
 */
import { esDate, esEuro, esNumber, escapeHtml } from '../reports/format';
import { invoiceTotals, lineBase, treatmentNote } from './calc';
import { qrSvg } from './qr';
import type { BusinessProfile, Invoice } from './types';
import { qrUrl, recordAmount, recordDate } from './verifactu';

const L = {
  es: {
    invoice: 'Factura',
    simplified: 'Factura simplificada',
    rectifying: 'Factura rectificativa',
    draft: 'BORRADOR · sin validez',
    number: 'Número',
    date: 'Fecha de expedición',
    opDate: 'Fecha de la operación',
    due: 'Vencimiento',
    issuer: 'Emisor',
    client: 'Cliente',
    desc: 'Concepto',
    qty: 'Cant.',
    price: 'Precio',
    disc: 'Dto.',
    amount: 'Importe',
    base: 'Base imponible',
    iva: 'IVA',
    ret: 'Retención IRPF',
    total: 'Total factura',
    toPay: 'Total a pagar',
    rectifies: 'Rectifica la factura',
    reason: 'Motivo',
    pay: 'Forma de pago: transferencia a',
    qrTop: 'QR tributario:',
    qrBottom: 'Factura verificable en la sede electrónica de la AEAT',
  },
  en: {
    invoice: 'Invoice',
    simplified: 'Simplified invoice',
    rectifying: 'Corrective invoice',
    draft: 'DRAFT · not valid',
    number: 'Number',
    date: 'Issue date',
    opDate: 'Date of supply',
    due: 'Due',
    issuer: 'From',
    client: 'Bill to',
    desc: 'Description',
    qty: 'Qty',
    price: 'Price',
    disc: 'Disc.',
    amount: 'Amount',
    base: 'Taxable base',
    iva: 'VAT',
    ret: 'IRPF withholding',
    total: 'Invoice total',
    toPay: 'Amount due',
    rectifies: 'Corrects invoice',
    reason: 'Reason',
    pay: 'Payment by bank transfer to',
    qrTop: 'QR tributario:',
    qrBottom: 'Factura verificable en la sede electrónica de la AEAT',
  },
};

function party(p: { name: string; taxId: string; address?: string; postcode?: string; city?: string; province?: string; country: string; email?: string }) {
  const place = [p.postcode, p.city, p.province].filter(Boolean).join(' ');
  return [
    `<strong>${escapeHtml(p.name)}</strong>`,
    p.taxId ? `NIF: ${escapeHtml(p.taxId)}` : '',
    escapeHtml(p.address),
    escapeHtml(place),
    p.country && p.country !== 'ES' ? escapeHtml(p.country) : '',
    escapeHtml(p.email),
  ]
    .filter(Boolean)
    .join('<br/>');
}

export function invoiceHtml(inv: Invoice, profile: BusinessProfile | undefined, lang: 'es' | 'en' = 'es', opts: { qrTest?: boolean } = {}): string {
  const t = L[lang];
  const tot = invoiceTotals(inv);
  const issuer = inv.issuer ?? profile;
  const title = inv.type === 'F2' ? t.simplified : inv.type === 'R1' || inv.type === 'R4' ? t.rectifying : t.invoice;
  const draft = inv.status === 'draft';
  const number = inv.fullNumber ?? '—';
  const note = treatmentNote(inv);
  const showQr = inv.origin === 'issued' && inv.status !== 'draft' && issuer && inv.fullNumber;
  const qr = showQr
    ? qrSvg(
        qrUrl(
          { issuerTaxId: issuer!.taxId.toUpperCase().replace(/[\s.-]/g, ''), invoiceNumber: number, issueDate: recordDate(inv.issueDate), importeTotal: recordAmount(tot.total) },
          { verifactu: true, test: opts.qrTest },
        ),
        120,
      )
    : '';
  const anyDisc = inv.lines.some((l) => l.discountPct);
  const rows = inv.lines
    .map(
      (l) => `<tr><td>${escapeHtml(l.description)}</td><td class="n">${String(l.quantity).replace('.', ',')}</td><td class="n">${esEuro(l.unitPrice)}</td>${
        anyDisc ? `<td class="n">${l.discountPct ? `${l.discountPct}%` : ''}</td>` : ''
      }<td class="n">${inv.treatment === 'standard' ? `${l.ivaRate}%` : '—'}</td><td class="n">${esEuro(lineBase(l))}</td></tr>`,
    )
    .join('');
  const ivaRows = tot.byRate
    .map((r) => `<tr><td>${t.base} ${inv.treatment === 'standard' ? `(${r.rate}%)` : ''}</td><td class="n">${esEuro(r.base)}</td></tr>` +
      (inv.treatment === 'standard' ? `<tr><td>${t.iva} ${r.rate}%</td><td class="n">${esEuro(r.iva)}</td></tr>` : ''))
    .join('');
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<style>
  @page { margin: 18mm 16mm; }
  body { font-family: -apple-system, 'Helvetica Neue', Helvetica, Arial, sans-serif; color: #1d2433; font-size: 11pt; }
  h1 { font-size: 22pt; margin: 0 0 2mm; letter-spacing: -0.5pt; }
  .muted { color: #6b7280; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10mm; }
  .meta td { padding: 1mm 0; padding-right: 4mm; }
  .parties { display: flex; gap: 10mm; margin: 8mm 0; }
  .parties > div { flex: 1; background: #f6f4ef; border-radius: 3mm; padding: 4mm; line-height: 1.45; }
  .label { font-size: 8pt; text-transform: uppercase; letter-spacing: 0.8pt; color: #6b7280; margin-bottom: 1.5mm; }
  table.lines { width: 100%; border-collapse: collapse; }
  table.lines th { text-align: left; font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.6pt; color: #6b7280; border-bottom: 1.5px solid #1d2433; padding: 2mm 1mm; }
  table.lines td { border-bottom: 1px solid #e5e1d8; padding: 2.5mm 1mm; vertical-align: top; }
  .n { text-align: right; white-space: nowrap; }
  .totals { margin-left: auto; width: 75mm; margin-top: 5mm; border-collapse: collapse; }
  .totals td { padding: 1.5mm 0; }
  .grand td { border-top: 1.5px solid #1d2433; font-weight: 700; font-size: 13pt; padding-top: 3mm; }
  .note { margin-top: 6mm; font-size: 9.5pt; }
  .draft { color: #b42318; font-weight: 700; letter-spacing: 1pt; }
  .qr { text-align: center; font-size: 8pt; }
</style></head><body>
<div class="head">
  <div>
    <h1>${title}</h1>
    ${draft ? `<div class="draft">${t.draft}</div>` : ''}
    <table class="meta">
      <tr><td class="muted">${t.number}</td><td><strong>${escapeHtml(number)}</strong></td></tr>
      <tr><td class="muted">${t.date}</td><td>${esDate(inv.issueDate)}</td></tr>
      ${inv.operationDate && inv.operationDate !== inv.issueDate ? `<tr><td class="muted">${t.opDate}</td><td>${esDate(inv.operationDate)}</td></tr>` : ''}
      ${inv.dueDate ? `<tr><td class="muted">${t.due}</td><td>${esDate(inv.dueDate)}</td></tr>` : ''}
    </table>
  </div>
  ${qr ? `<div class="qr"><div>${t.qrTop}</div>${qr}<div>${t.qrBottom}</div></div>` : ''}
</div>
<div class="parties">
  <div><div class="label">${t.issuer}</div>${issuer ? party(issuer) : ''}</div>
  ${inv.type === 'F2' && !inv.client.name ? '' : `<div><div class="label">${t.client}</div>${party(inv.client)}</div>`}
</div>
${inv.rectifies ? `<p class="note"><strong>${t.rectifies} ${escapeHtml(inv.rectifies.fullNumber)}</strong> (${esDate(inv.rectifies.issueDate)}). ${t.reason}: ${escapeHtml(inv.rectifies.reason)}</p>` : ''}
<table class="lines"><thead><tr><th>${t.desc}</th><th class="n">${t.qty}</th><th class="n">${t.price}</th>${anyDisc ? `<th class="n">${t.disc}</th>` : ''}<th class="n">${t.iva}</th><th class="n">${t.amount}</th></tr></thead><tbody>${rows}</tbody></table>
<table class="totals">
  ${ivaRows}
  <tr class="grand"><td>${t.total}</td><td class="n">${esEuro(tot.total)}</td></tr>
  ${tot.retencion ? `<tr><td>${t.ret} (${esNumber(inv.retencionPct * 100).replace(/,00$/, '')}%)</td><td class="n">−${esEuro(tot.retencion)}</td></tr><tr class="grand"><td>${t.toPay}</td><td class="n">${esEuro(tot.toPay)}</td></tr>` : ''}
</table>
${note ? `<p class="note">${escapeHtml(note)}</p>` : ''}
${profile?.iban ? `<p class="note">${t.pay} ${escapeHtml(profile.iban)}</p>` : ''}
${inv.notes ? `<p class="note">${escapeHtml(inv.notes)}</p>` : ''}
${profile?.footer ? `<p class="note muted">${escapeHtml(profile.footer)}</p>` : ''}
</body></html>`;
}
