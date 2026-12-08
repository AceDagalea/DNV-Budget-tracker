import type { BudgetData } from '../../budget';
import { invoiceTotals, lineBase, suggestedRetencion, suggestedTreatment, treatmentNote } from '../calc';
import { invoiceHtml } from '../document';
import { cancelInvoice, draftRectification, issueInvoice, issuingAvailable } from '../issuing';
import { isValidSpanishTaxId, spanishTaxIdKind } from '../nif';
import { formatInvoiceNumber, nextNumber } from '../numbering';
import type { BusinessProfile, Invoice } from '../types';
import { invoiceProblems, profileProblems } from '../validate';
import { altaHashInput, anulacionHashInput, qrUrl, recordAmount, recordDate, timestampWithOffset, verifyChain } from '../verifactu';
import { sha256Hex } from '../../crypto/sha256';

const profile: BusinessProfile = {
  name: 'Ian Ace',
  taxId: '12345678Z',
  address: 'Calle Mayor 1',
  postcode: '29001',
  city: 'Málaga',
  country: 'ES',
  professional: true,
};

const draft = (over: Partial<Invoice> = {}): Invoice => ({
  id: 'inv1',
  origin: 'issued',
  status: 'draft',
  type: 'F1',
  series: 'F2026',
  issueDate: '2026-12-08',
  client: { name: 'Cliente SL', taxId: 'B12345674', address: 'Gran Vía 2', postcode: '28013', city: 'Madrid', country: 'ES', isBusiness: true },
  lines: [{ id: 'l1', description: 'Diseño web', quantity: 10, unitPrice: 5000, ivaRate: 21 }],
  treatment: 'standard',
  retencionPct: 15,
  createdAt: '2026-12-08T10:00:00Z',
  updatedAt: '2026-12-08T10:00:00Z',
  ...over,
});

describe('Spanish tax ids', () => {
  it('checks DNI, NIE and CIF control characters', () => {
    expect(spanishTaxIdKind('12345678Z')).toBe('dni');
    expect(spanishTaxIdKind('12345678A')).toBe('invalid');
    expect(spanishTaxIdKind('X1234567L')).toBe('nie');
    expect(spanishTaxIdKind('B12345674')).toBe('cif');
    expect(spanishTaxIdKind('A58818501')).toBe('cif');
    expect(isValidSpanishTaxId('B12345675')).toBe(false);
    expect(isValidSpanishTaxId(' 12.345.678-z ')).toBe(true);
  });
});

describe('invoice totals', () => {
  it('works out base, IVA per rate, retención and total', () => {
    const t = invoiceTotals(draft());
    expect(t).toMatchObject({ base: 50000, iva: 10500, retencion: 7500, total: 60500, toPay: 53000 });
  });
  it('groups lines by rate and rounds IVA once per rate', () => {
    const t = invoiceTotals(
      draft({
        lines: [
          { id: 'a', description: 'A', quantity: 1, unitPrice: 333, ivaRate: 21 },
          { id: 'b', description: 'B', quantity: 1, unitPrice: 333, ivaRate: 21 },
          { id: 'c', description: 'C', quantity: 3, unitPrice: 1000, ivaRate: 10, discountPct: 10 },
        ],
        retencionPct: 0,
      }),
    );
    expect(t.byRate).toEqual([
      { rate: 21, base: 666, iva: 140 },
      { rate: 10, base: 2700, iva: 270 },
    ]);
  });
  it('charges no IVA for no-IVA treatments and gives the legal mention', () => {
    const inv = draft({ treatment: 'euServices', retencionPct: 0 });
    expect(invoiceTotals(inv).iva).toBe(0);
    expect(treatmentNote(inv)).toMatch(/Inversión del sujeto pasivo/);
    expect(treatmentNote(draft())).toBeUndefined();
  });
  it('rounds negative lines symmetrically', () => {
    expect(lineBase({ quantity: -1, unitPrice: 1005, discountPct: 50 })).toBe(-503);
  });
});

describe('suggestions', () => {
  it('suggests retención only for professionals billing Spanish businesses', () => {
    const es = { isBusiness: true, country: 'ES' };
    expect(suggestedRetencion(profile, es, '2026-03-01')).toBe(15);
    expect(suggestedRetencion({ ...profile, activityStart: '2024-06-01' }, es, '2026-03-01')).toBe(7);
    expect(suggestedRetencion({ ...profile, activityStart: '2023-06-01' }, es, '2026-03-01')).toBe(15);
    expect(suggestedRetencion(profile, { isBusiness: false, country: 'ES' }, '2026-03-01')).toBe(0);
    expect(suggestedRetencion(profile, { isBusiness: true, country: 'DE' }, '2026-03-01')).toBe(0);
    expect(suggestedRetencion({ ...profile, professional: false }, es, '2026-03-01')).toBe(0);
  });
  it('suggests IVA treatment from the client location', () => {
    expect(suggestedTreatment({ isBusiness: true, country: 'ES' })).toBe('standard');
    expect(suggestedTreatment({ isBusiness: true, country: 'DE' })).toBe('euServices');
    expect(suggestedTreatment({ isBusiness: false, country: 'FR' })).toBe('standard');
    expect(suggestedTreatment({ isBusiness: true, country: 'US' })).toBe('nonEuServices');
    expect(suggestedTreatment({ isBusiness: true, country: 'FR' }, true)).toBe('euGoods');
  });
});

describe('validation', () => {
  it('needs a complete business profile', () => {
    expect(profileProblems(undefined)).toHaveLength(1);
    expect(profileProblems(profile)).toEqual([]);
    expect(profileProblems({ ...profile, taxId: '12345678A' })[0]).toMatch(/NIF/);
  });
  it('accepts a complete invoice and lists what is missing', () => {
    expect(invoiceProblems(draft(), [])).toEqual([]);
    const bad = draft({ client: { name: '', taxId: '', country: 'ES', isBusiness: true }, lines: [] });
    expect(invoiceProblems(bad, []).length).toBeGreaterThanOrEqual(3);
  });
  it('keeps the series in date order and limits simplified invoices to €400', () => {
    const issued = draft({ id: 'x', status: 'issued', number: 1, issueDate: '2026-12-10' });
    expect(invoiceProblems(draft(), [issued]).join()).toMatch(/can’t be before/);
    const big = draft({ type: 'F2', lines: [{ id: 'l', description: 'x', quantity: 1, unitPrice: 40000, ivaRate: 21 }] });
    expect(invoiceProblems(big, []).join()).toMatch(/€400/);
  });
  it('forbids negative lines outside rectifying invoices', () => {
    const neg = draft({ lines: [{ id: 'l', description: 'x', quantity: -1, unitPrice: 100, ivaRate: 21 }] });
    expect(invoiceProblems(neg, []).join()).toMatch(/rectifying/);
  });
});

describe('Veri*factu records', () => {
  it('reproduces the AEAT worked examples for the hash chain', () => {
    const first = altaHashInput({
      issuerTaxId: '89890001K',
      invoiceNumber: '12345678/G33',
      issueDate: '01-01-2024',
      type: 'F1',
      cuotaTotal: '12.35',
      importeTotal: '123.45',
      previousHash: '',
      generatedAt: '2024-01-01T19:20:30+01:00',
    });
    expect(first).toBe(
      'IDEmisorFactura=89890001K&NumSerieFactura=12345678/G33&FechaExpedicionFactura=01-01-2024&TipoFactura=F1&CuotaTotal=12.35&ImporteTotal=123.45&Huella=&FechaHoraHusoGenRegistro=2024-01-01T19:20:30+01:00',
    );
    const h1 = sha256Hex(first);
    expect(h1).toBe('3C464DAF61ACB827C65FDA19F352A4E3BDC2C640E9E9FC4CC058073F38F12F60');
    const h2 = sha256Hex(
      altaHashInput({
        issuerTaxId: '89890001K',
        invoiceNumber: '12345679/G34',
        issueDate: '01-01-2024',
        type: 'F1',
        cuotaTotal: '12.35',
        importeTotal: '123.45',
        previousHash: h1,
        generatedAt: '2024-01-01T19:20:35+01:00',
      }),
    );
    expect(h2).toBe('F7B94CFD8924EDFF273501B01EE5153E4CE8F259766F88CF6ACB8935802A2B97');
  });
  it('builds the anulación input in the specified order', () => {
    expect(
      anulacionHashInput({ issuerTaxId: 'A', invoiceNumber: 'N', issueDate: '01-01-2026', previousHash: 'H', generatedAt: 'T' }),
    ).toBe('IDEmisorFacturaAnulada=A&NumSerieFacturaAnulada=N&FechaExpedicionFacturaAnulada=01-01-2026&Huella=H&FechaHoraHusoGenRegistro=T');
  });
  it('formats amounts, dates and timestamps', () => {
    expect(recordAmount(12340)).toBe('123.40');
    expect(recordAmount(-5)).toBe('-0.05');
    expect(recordDate('2026-12-08')).toBe('08-12-2026');
    const d = new Date(Date.UTC(2026, 11, 8, 16, 20, 30));
    expect(timestampWithOffset(d, 60)).toBe('2026-12-08T17:20:30+01:00');
    expect(timestampWithOffset(new Date(Date.UTC(2026, 6, 1, 22, 0, 0)), 120)).toBe('2026-07-02T00:00:00+02:00');
    expect(timestampWithOffset(d, 0)).toBe('2026-12-08T16:20:30+00:00');
  });
  it('builds the QR address with encoded values', () => {
    const url = qrUrl({ issuerTaxId: '89890001K', invoiceNumber: '12345678&G33', issueDate: '01-01-2024', importeTotal: '241.40' }, { verifactu: true, test: true });
    expect(url).toBe('https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR?nif=89890001K&numserie=12345678%26G33&fecha=01-01-2024&importe=241.40');
  });
});

describe('issuing', () => {
  const base = (): BudgetData => ({ version: 1, months: {}, business: profile, invoices: [draft()] });
  const now = new Date(Date.UTC(2026, 11, 8, 16, 0, 0));

  it('is only available in development builds', () => {
    expect(issuingAvailable({}, false)).toBe(false);
    expect(issuingAvailable({}, true)).toBe(true);
    expect(issuingAvailable({ invoiceIssuing: false }, true)).toBe(false);
  });

  it('numbers the invoice, snapshots the issuer and chains a record', () => {
    const r = issueInvoice(base(), 'inv1', now, 60);
    if (!r.ok) throw new Error(r.problems.join());
    expect(r.invoice).toMatchObject({ status: 'issued', number: 1, fullNumber: 'F2026-0001', issuer: { taxId: '12345678Z' } });
    const log = r.data.billingLog!;
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ kind: 'alta', previousHash: '', cuotaTotal: '105.00', importeTotal: '605.00', issueDate: '08-12-2026', generatedAt: '2026-12-08T17:00:00+01:00' });
    expect(verifyChain(log).ok).toBe(true);

    // A second invoice gets the next number and chains to the first record.
    const d2 = { ...r.data, invoices: [...r.data.invoices!, draft({ id: 'inv2' })] };
    const r2 = issueInvoice(d2, 'inv2', now, 60);
    if (!r2.ok) throw new Error(r2.problems.join());
    expect(r2.invoice.fullNumber).toBe('F2026-0002');
    expect(r2.data.billingLog![1].previousHash).toBe(log[0].hash);
    expect(verifyChain(r2.data.billingLog!).ok).toBe(true);

    // Voiding adds an anulación record; nothing earlier changes.
    const voided = cancelInvoice(r2.data, 'inv1', now, 60);
    expect(voided.invoices!.find((i) => i.id === 'inv1')!.status).toBe('cancelled');
    expect(voided.billingLog).toHaveLength(3);
    expect(voided.billingLog![2]).toMatchObject({ kind: 'anulacion', invoiceNumber: 'F2026-0001' });
    expect(verifyChain(voided.billingLog!).ok).toBe(true);

    // Tampering with a record breaks the chain.
    const tampered = voided.billingLog!.map((x, i) => (i === 0 ? { ...x, importeTotal: '1.00' } : x));
    expect(verifyChain(tampered)).toEqual({ ok: false, brokenAt: log[0].id });
  });

  it('refuses incomplete invoices and non-drafts', () => {
    const r = issueInvoice({ ...base(), business: undefined }, 'inv1', now);
    expect(r.ok).toBe(false);
    const issued = issueInvoice(base(), 'inv1', now);
    if (!issued.ok) throw new Error();
    expect(issueInvoice(issued.data, 'inv1', now).ok).toBe(false);
  });

  it('drafts a rectifying invoice that reverses the original in its own series', () => {
    const issued = issueInvoice(base(), 'inv1', now);
    if (!issued.ok) throw new Error();
    let n = 0;
    const r = draftRectification(issued.invoice, { invoice: 'r1', line: () => `rl${++n}` }, '2026-12-09', 'Precio erróneo');
    expect(r).toMatchObject({ type: 'R1', series: 'R2026', status: 'draft', rectifies: { fullNumber: 'F2026-0001', reason: 'Precio erróneo' } });
    expect(invoiceTotals(r).total).toBe(-60500);
    expect(invoiceProblems(r, issued.data.invoices!)).toEqual([]);
  });

  it('numbers series independently', () => {
    const list = [draft({ id: 'a', status: 'issued', number: 4 }), draft({ id: 'b', series: 'R2026', status: 'issued', number: 1 })];
    expect(nextNumber(list, 'F2026')).toBe(5);
    expect(nextNumber(list, 'R2026')).toBe(2);
    expect(formatInvoiceNumber('F2026', 12)).toBe('F2026-0012');
  });
});

describe('invoice document', () => {
  it('prints the legal content, QR for issued invoices, and escapes text', () => {
    const d: BudgetData = { version: 1, months: {}, business: profile, invoices: [draft({ notes: '<script>x</script>' })] };
    const r = issueInvoice(d, 'inv1', new Date(Date.UTC(2026, 11, 8, 16)));
    if (!r.ok) throw new Error();
    const html = invoiceHtml(r.invoice, profile, 'es');
    expect(html).toContain('F2026-0001');
    expect(html).toContain('08/12/2026');
    expect(html).toContain('12345678Z');
    expect(html).toContain('B12345674');
    expect(html).toContain('Retención IRPF');
    expect(html).toContain('605,00 €');
    expect(html).toContain('530,00 €');
    expect(html).toContain('QR tributario');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(invoiceHtml(draft(), profile, 'en')).toContain('DRAFT');
  });
});
