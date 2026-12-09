import { inflateRaw } from 'pako';

import { allDataSheets } from '../reports/dataExport';
import { quarterExpenses, quarterInvoices, quarterPackSheets } from '../reports/quarterPack';
import { buildXlsx, colName, crc32, dateSerial, sheetName, xmlText } from '../reports/xlsx';
import type { BudgetData } from '../budget';

/** Read a zip made by buildXlsx back into { path: text }. */
function unzip(bytes: Uint8Array): Record<string, string> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: Record<string, string> = {};
  let p = 0;
  while (v.getUint32(p, true) === 0x04034b50) {
    const size = v.getUint32(p + 18, true);
    const nameLen = v.getUint16(p + 26, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 30, p + 30 + nameLen));
    const data = bytes.subarray(p + 30 + nameLen, p + 30 + nameLen + size);
    const raw = inflateRaw(data);
    expect(crc32(raw)).toBe(v.getUint32(p + 14, true));
    out[name] = new TextDecoder().decode(raw);
    p += 30 + nameLen + size;
  }
  return out;
}

const data: BudgetData = {
  version: 1,
  months: {
    '2026-10': {
      month: '2026-10',
      incomes: [{ id: 'a', name: 'Ian', amount: 300000 }],
      expenses: [{ id: 'f', name: 'Cuota autónomo', amount: 30000, deductiblePercent: 100, category: 'work' }],
      oneOffs: [{ id: 'o', name: '=HYPERLINK("x") & <b>', amount: 12100, deductiblePercent: 100, ivaRate: 21, date: '2026-10-05' }],
    },
  },
  invoices: [
    {
      id: 'i',
      origin: 'logged',
      status: 'issued',
      type: 'F1',
      series: 'A',
      fullNumber: 'A-7',
      issueDate: '2026-11-02',
      client: { name: 'Cliente; SL', taxId: 'B12345674', country: 'ES', isBusiness: true },
      lines: [{ id: 'l', description: 'x', quantity: 1, unitPrice: 100000, ivaRate: 21 }],
      treatment: 'standard',
      retencionPct: 15,
      createdAt: '',
      updatedAt: '',
    },
  ],
  goals: [{ id: 'g', name: 'Coche', target: 600000, saved: 150000, by: '2027-05', createdAt: '', updatedAt: '' }],
};

describe('xlsx writer', () => {
  it('has the helpers right', () => {
    expect(colName(0)).toBe('A');
    expect(colName(25)).toBe('Z');
    expect(colName(26)).toBe('AA');
    expect(colName(701)).toBe('ZZ');
    expect(dateSerial('2026-01-01')).toBe(46023);
    expect(dateSerial('1900-03-01')).toBe(61);
    expect(dateSerial('soon')).toBeNull();
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(xmlText('a & <b> "c"\u0001')).toBe('a &amp; &lt;b&gt; &quot;c&quot;');
    expect(xmlText('ok 😀 \uD800 x')).toBe('ok 😀  x');
    const taken = new Set<string>();
    expect(sheetName('Facturas', taken)).toBe('Facturas');
    expect(sheetName('facturas', taken)).toBe('facturas 2');
    expect(sheetName('a/b?c*[d]:e\\f', taken)).toBe('a b c  d  e f');
    expect(sheetName('x'.repeat(40), taken)).toHaveLength(31);
  });

  it('writes the quarter pack as a valid workbook with typed cells and text never as formulas', () => {
    const files = unzip(
      buildXlsx(
        quarterPackSheets({
          businessName: 'Ian',
          taxId: 'X1234567L',
          year: 2026,
          quarter: 4,
          invoices: quarterInvoices(data, 2026, 4),
          expenses: quarterExpenses(data, 2026, 4),
          regime: 'general',
        }),
      ),
    );
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining([
        '[Content_Types].xml',
        '_rels/.rels',
        'xl/workbook.xml',
        'xl/styles.xml',
        'xl/sharedStrings.xml',
        'xl/worksheets/sheet3.xml',
      ]),
    );
    expect(files['xl/workbook.xml']).toContain('<sheet name="Resumen" sheetId="1" r:id="rId1"/><sheet name="Facturas"');
    const inv = files['xl/worksheets/sheet2.xml'];
    // Date 02/11/2026 as a serial with the date style, base 1000 € as a number with the euro style, 15% as 0.15.
    expect(inv).toContain(`<c r="A2" s="3"><v>${dateSerial('2026-11-02')}</v></c>`);
    expect(inv).toContain('<c r="G2" s="2"><v>1000</v></c>');
    expect(inv).toContain('<c r="J2" s="4"><v>0.15</v></c>');
    expect(inv).toContain('<pane ySplit="1"');
    expect(inv).toContain('<autoFilter ref="A1:O2"/>');
    expect(inv).not.toContain('<f>');
    expect(files['xl/sharedStrings.xml']).toContain('=HYPERLINK(&quot;x&quot;) &amp; &lt;b&gt;');
    expect(files['xl/sharedStrings.xml']).toContain('Cliente; SL');
    // Summary totals: base 1000, IRPF expenses 300 + 100.
    const sum = files['xl/worksheets/sheet1.xml'];
    expect(sum).toContain('<v>1000</v>');
    expect(sum).toContain('<v>400</v>');
  });

  it('exports all the data with months, entries, invoices and goals', () => {
    const sheets = allDataSheets(data, 'en');
    expect(sheets.map((s) => s.name)).toEqual(['Months', 'Entries', 'Invoices', 'Goals']);
    expect(sheets[0].rows[1]).toEqual([
      { month: '2026-10' },
      { money: 300000 },
      { money: 30000 },
      { money: 12100 },
      { money: 257900 },
      { money: 257900 },
      { money: 42100 },
    ]);
    expect(sheets[1].rows).toHaveLength(4);
    expect(sheets[2].rows[0][0]).toBe('Date');
    expect(sheets[3].rows[1]).toEqual(['Coche', { money: 600000 }, { money: 150000 }, { money: 450000 }, { month: '2027-05' }]);
    const files = unzip(buildXlsx(sheets));
    expect(files['xl/worksheets/sheet1.xml']).toContain(`<c r="A2" s="8"><v>${dateSerial('2026-10-01')}</v></c>`);
  });
});
