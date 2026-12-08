/**
 * Veri*factu billing records (registros de facturación).
 *
 * Rules, from Real Decreto 1007/2023 and Orden HAC/1177/2024 (BOE-A-2024-22138), and the AEAT
 * technical specs for the record hash and the QR code:
 * - Every invoice issued creates an "alta" record; an invoice issued by mistake is voided with an
 *   "anulación" record. Records are never changed or deleted: corrections are new records.
 * - Each record carries the SHA-256 hash ("huella") of a fixed set of its fields plus the hash of
 *   the previous record of the same issuer, so the records form a chain.
 * - The invoice shows a QR code that lets the client check it with the AEAT.
 *
 * Hash input (checked against the AEAT worked examples in the tests):
 *   alta:      IDEmisorFactura=…&NumSerieFactura=…&FechaExpedicionFactura=DD-MM-YYYY&TipoFactura=…
 *              &CuotaTotal=…&ImporteTotal=…&Huella=<previous or empty>&FechaHoraHusoGenRegistro=<ISO with offset>
 *   anulación: IDEmisorFacturaAnulada=…&NumSerieFacturaAnulada=…&FechaExpedicionFacturaAnulada=…
 *              &Huella=…&FechaHoraHusoGenRegistro=…
 * Values are trimmed, joined with "&", UTF-8 encoded, hashed, and written as uppercase hex.
 *
 * Sending records to the AEAT (VERI*FACTU mode) needs a server with the taxpayer's certificate and is
 * not done here yet: records wait with submission 'pending'. Issuing stays switched off in store
 * builds until that exists (see ./issuing).
 */
import { sha256Hex } from '../crypto/sha256';
import type { Cents } from '../money';
import type { InvoiceType } from './types';

export type BillingRecord = {
  id: string;
  kind: 'alta' | 'anulacion';
  invoiceId: string;
  issuerTaxId: string;
  /** NumSerieFactura: the full invoice number. */
  invoiceNumber: string;
  /** FechaExpedicionFactura, DD-MM-YYYY. */
  issueDate: string;
  type?: InvoiceType;
  /** CuotaTotal and ImporteTotal as written into the hash, e.g. "12.35". Alta only. */
  cuotaTotal?: string;
  importeTotal?: string;
  /** Hash of the previous record of this issuer, '' for the first. */
  previousHash: string;
  /** FechaHoraHusoGenRegistro, e.g. 2026-12-08T17:20:30+01:00. */
  generatedAt: string;
  hash: string;
  /** Sending to the AEAT, done by the server once it exists. */
  submission: 'pending' | 'accepted' | 'rejected';
};

/** Amount as written into a record: dot decimal, two decimals ("123.40"). */
export const recordAmount = (cents: Cents) => (cents < 0 ? '-' : '') + (Math.abs(cents) / 100).toFixed(2);

/** "YYYY-MM-DD" to the DD-MM-YYYY the records use. */
export const recordDate = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;

/**
 * Local date and time with its UTC offset, e.g. "2026-12-08T17:20:30+01:00". The offset is the
 * device's own (+01:00/+02:00 on the mainland, +00:00/+01:00 in the Canary Islands).
 */
export function timestampWithOffset(date: Date, offsetMinutes = -date.getTimezoneOffset()): string {
  const local = new Date(date.getTime() + offsetMinutes * 60000);
  const p = (n: number) => String(n).padStart(2, '0');
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const off = Math.abs(offsetMinutes);
  return (
    `${local.getUTCFullYear()}-${p(local.getUTCMonth() + 1)}-${p(local.getUTCDate())}` +
    `T${p(local.getUTCHours())}:${p(local.getUTCMinutes())}:${p(local.getUTCSeconds())}` +
    `${sign}${p(Math.floor(off / 60))}:${p(off % 60)}`
  );
}

const join = (pairs: [string, string][]) => pairs.map(([k, v]) => `${k}=${v.trim()}`).join('&');

export function altaHashInput(r: {
  issuerTaxId: string;
  invoiceNumber: string;
  issueDate: string;
  type: InvoiceType;
  cuotaTotal: string;
  importeTotal: string;
  previousHash: string;
  generatedAt: string;
}): string {
  return join([
    ['IDEmisorFactura', r.issuerTaxId],
    ['NumSerieFactura', r.invoiceNumber],
    ['FechaExpedicionFactura', r.issueDate],
    ['TipoFactura', r.type],
    ['CuotaTotal', r.cuotaTotal],
    ['ImporteTotal', r.importeTotal],
    ['Huella', r.previousHash],
    ['FechaHoraHusoGenRegistro', r.generatedAt],
  ]);
}

export function anulacionHashInput(r: {
  issuerTaxId: string;
  invoiceNumber: string;
  issueDate: string;
  previousHash: string;
  generatedAt: string;
}): string {
  return join([
    ['IDEmisorFacturaAnulada', r.issuerTaxId],
    ['NumSerieFacturaAnulada', r.invoiceNumber],
    ['FechaExpedicionFacturaAnulada', r.issueDate],
    ['Huella', r.previousHash],
    ['FechaHoraHusoGenRegistro', r.generatedAt],
  ]);
}

export const recordHash = (r: BillingRecord): string =>
  sha256Hex(
    r.kind === 'alta'
      ? altaHashInput({ ...r, type: r.type ?? 'F1', cuotaTotal: r.cuotaTotal ?? '', importeTotal: r.importeTotal ?? '' })
      : anulacionHashInput(r),
  );

/** The latest record of an issuer: the one the next record chains to. */
export function lastRecord(log: BillingRecord[], issuerTaxId: string): BillingRecord | undefined {
  for (let i = log.length - 1; i >= 0; i--) if (log[i].issuerTaxId === issuerTaxId) return log[i];
  return undefined;
}

/** Check a log: every record's hash is right and points at the record before it of the same issuer. */
export function verifyChain(log: BillingRecord[]): { ok: boolean; brokenAt?: string } {
  const last = new Map<string, string>();
  for (const r of log) {
    if ((last.get(r.issuerTaxId) ?? '') !== r.previousHash || recordHash(r) !== r.hash) return { ok: false, brokenAt: r.id };
    last.set(r.issuerTaxId, r.hash);
  }
  return { ok: true };
}

/**
 * QR code address for an invoice. The client scans it to check the invoice with the AEAT.
 * Parameters nif, numserie, fecha (DD-MM-YYYY) and importe (ImporteTotal), URL-encoded.
 * VERI*FACTU invoices use ValidarQR; invoices whose records are kept but not sent use ValidarQRNoVerifactu.
 */
export function qrUrl(
  r: { issuerTaxId: string; invoiceNumber: string; issueDate: string; importeTotal: string },
  opts: { verifactu: boolean; test?: boolean },
): string {
  const host = opts.test ? 'https://prewww2.aeat.es' : 'https://www2.agenciatributaria.gob.es';
  const path = opts.verifactu ? 'ValidarQR' : 'ValidarQRNoVerifactu';
  const q = [
    ['nif', r.issuerTaxId],
    ['numserie', r.invoiceNumber],
    ['fecha', r.issueDate],
    ['importe', r.importeTotal],
  ]
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
  return `${host}/wlpl/TIKE-CONT/${path}?${q}`;
}
