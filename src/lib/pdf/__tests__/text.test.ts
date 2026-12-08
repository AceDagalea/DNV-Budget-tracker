import { readFileSync } from 'fs';
import { join } from 'path';
import { deflate } from 'pako';

import { modelo130FromLines } from '../../tax/modelo130Text';
import { MAX_PDF_BYTES, extractPdfText, linesOf } from '../text';

const fixture = (name: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures', name)));
const read = (name: string) => {
  const t = extractPdfText(fixture(name));
  return modelo130FromLines(linesOf(t.runs).map((l) => l.text), t.fields);
};

const Q3 = { '01': 2700000, '02': 562500, '03': 2137500, '07': 142500, '19': 142500 };

describe('reading a Modelo 130 PDF on the phone', () => {
  it.each(['modelo130-helvetica.pdf', 'modelo130-ttf.pdf', 'modelo130-libreoffice.pdf'])('reads every box from %s', (name) => {
    const r = read(name);
    expect(r.found).toHaveLength(15);
    for (const [box, v] of Object.entries(Q3)) expect(r.boxes[box as keyof typeof Q3]).toBe(v);
    expect(r.problems).toEqual([]);
    expect(r.year).toBe(2026);
    expect(r.quarter).toBe(3);
  });

  it('reads the values of form fields', () => {
    const r = read('modelo130-form.pdf');
    expect(r.found).toHaveLength(15);
    expect(r.boxes['01']).toBe(2700000);
    expect(r.quarter).toBe(2);
  });

  it('keeps the text in reading order', () => {
    const lines = linesOf(extractPdfText(fixture('modelo130-ttf.pdf')).runs).map((l) => l.text);
    expect(lines[0]).toBe('Modelo 130 - IRPF. Pago fraccionado');
    expect(lines).toContain('Ingresos computables 01 27.000,00');
  });

  it('reads objects packed in a compressed object stream', () => {
    // A hand-made PDF whose page, font and catalog live in an object stream (PDF 1.5 style).
    const content = 'BT /F1 10 Tf 50 700 Td (Ingresos 01 1.000,00) Tj ET';
    const objs = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /Contents 5 0 R /Resources << /Font << /F1 4 0 R >> >> >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ];
    let header = '';
    let body = '';
    objs.forEach((o, i) => {
      header += `${i + 1} ${body.length} `;
      body += o + '\n';
    });
    const packed = deflate(new TextEncoder().encode(header + body));
    const latin = (b: Uint8Array) => Array.from(b, (x) => String.fromCharCode(x)).join('');
    const pdf =
      '%PDF-1.5\n' +
      `5 0 obj << /Length ${content.length} >> stream\n${content}\nendstream endobj\n` +
      `6 0 obj << /Type /ObjStm /N 4 /First ${header.length} /Filter /FlateDecode /Length ${packed.length} >> stream\n${latin(packed)}\nendstream endobj\n%%EOF`;
    const t = extractPdfText(Uint8Array.from(pdf, (c) => c.charCodeAt(0)));
    expect(linesOf(t.runs).map((l) => l.text)).toEqual(['Ingresos 01 1.000,00']);
  });

  it('rejects a file that is not a PDF', () => {
    expect(() => extractPdfText(new TextEncoder().encode('hello'))).toThrow();
  });

  it('skips a compressed stream that would grow too large (a "zip bomb"), without crashing', () => {
    // 40 MB of zeros compresses to about 40 KB.
    const bomb = deflate(new Uint8Array(40 * 1024 * 1024));
    const latin = (b: Uint8Array) => Array.from(b, (x) => String.fromCharCode(x)).join('');
    const pdf =
      '%PDF-1.5\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n' +
      '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n' +
      '3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj\n' +
      `4 0 obj << /Filter /FlateDecode /Length ${bomb.length} >> stream\n${latin(bomb)}\nendstream endobj\n%%EOF`;
    expect(extractPdfText(Uint8Array.from(pdf, (c) => c.charCodeAt(0))).runs).toEqual([]);
  });

  it('refuses a file over the size limit', () => {
    const big = new Uint8Array(MAX_PDF_BYTES + 1);
    big.set(new TextEncoder().encode('%PDF-1.5'));
    expect(() => extractPdfText(big)).toThrow('PDF too large');
  });
});
