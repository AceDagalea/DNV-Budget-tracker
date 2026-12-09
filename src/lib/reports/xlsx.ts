/**
 * A small Excel (.xlsx) writer in plain TypeScript, so exports work the same on iPhone, Android and the
 * web without a native module. An .xlsx file is a zip of XML parts; this writes the few parts Excel,
 * Google Sheets, Numbers and LibreOffice need: one sheet per table, a bold frozen header row with
 * filters, real numbers (euros, percentages) and real dates, so totals and sorting work straight away.
 *
 * Text is always stored as text, never as a formula, so a value like "=HYPERLINK(...)" can't run.
 */
import { deflateRaw } from 'pako';

import type { Cents } from '../money';

/** A cell: text, a plain number, euros (in cents), a percentage (21 = 21%), a date ("YYYY-MM-DD") or a month ("YYYY-MM"). */
export type XCell =
  | string
  | number
  | null
  | undefined
  | { money: Cents; bold?: boolean }
  | { pct: number }
  | { date: string }
  | { month: string }
  | { text: string; bold?: boolean };

export type XSheet = {
  name: string;
  rows: XCell[][];
  /** First row is a header: bold, frozen, with filters. Default true. */
  header?: boolean;
  /** Column widths in characters. Missing ones are worked out from the content. */
  widths?: number[];
};

// Style ids, in the order of cellXfs in styles.xml below.
const S = { plain: 0, header: 1, money: 2, date: 3, pct: 4, pctDec: 5, bold: 6, boldMoney: 7, month: 8 } as const;

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** Text safe for XML: escaped, without the control characters XML forbids, and within Excel's cell limit. */
export function xmlText(s: string): string {
  return (
    s
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
      // Lone surrogate halves (half an emoji) aren't valid XML either; matched pairs are kept.
      .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, (m) => (m.length === 2 ? m : ''))
      .slice(0, 32767)
      .replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!)
  );
}

/** Excel sheet names: up to 31 characters, none of : \ / ? * [ ], and unique in the workbook. */
export function sheetName(name: string, taken: Set<string>): string {
  const base =
    name
      .replace(/[:\\/?*[\]]/g, ' ')
      .trim()
      .slice(0, 31) || 'Hoja';
  let out = base;
  for (let n = 2; taken.has(out.toLowerCase()); n++) out = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
  taken.add(out.toLowerCase());
  return out;
}

/** "A", "B", ... "Z", "AA" ... */
export function colName(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** "YYYY-MM-DD" to an Excel date serial (days since 30 Dec 1899), or null if it isn't a date. */
export function dateSerial(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(t) ? null : t / 86400000 + 25569;
}

/** How wide a cell reads, in characters, for automatic column widths. */
function cellLength(c: XCell): number {
  if (c === null || c === undefined) return 0;
  if (typeof c === 'string') return Math.max(...c.split('\n').map((l) => l.length));
  if (typeof c === 'number') return String(c).length;
  if ('money' in c) return String(Math.abs(Math.round(c.money / 100))).length + 7;
  if ('pct' in c) return 6;
  if ('date' in c) return 12;
  if ('month' in c) return 10;
  return c.text.length;
}

function sheetXml(sheet: XSheet, strings: Map<string, number>): string {
  const header = sheet.header !== false && sheet.rows.length > 0;
  const nCols = Math.max(1, ...sheet.rows.map((r) => r.length));
  const str = (s: string) => {
    let i = strings.get(s);
    if (i === undefined) strings.set(s, (i = strings.size));
    return i;
  };

  const rowsXml = sheet.rows
    .map((row, r) => {
      const cells = row
        .map((c, col) => {
          const ref = `${colName(col)}${r + 1}`;
          if (c === null || c === undefined || c === '') return '';
          if (typeof c === 'string') return `<c r="${ref}" t="s"${header && r === 0 ? ` s="${S.header}"` : ''}><v>${str(c)}</v></c>`;
          if (typeof c === 'number') return Number.isFinite(c) ? `<c r="${ref}"><v>${c}</v></c>` : '';
          if ('money' in c) return `<c r="${ref}" s="${c.bold ? S.boldMoney : S.money}"><v>${Math.round(c.money) / 100}</v></c>`;
          if ('pct' in c) {
            if (!Number.isFinite(c.pct)) return '';
            return `<c r="${ref}" s="${Number.isInteger(c.pct) ? S.pct : S.pctDec}"><v>${c.pct / 100}</v></c>`;
          }
          if ('date' in c) {
            const d = dateSerial(c.date);
            return d === null ? `<c r="${ref}" t="s"><v>${str(c.date)}</v></c>` : `<c r="${ref}" s="${S.date}"><v>${d}</v></c>`;
          }
          if ('month' in c) {
            const d = dateSerial(`${c.month}-01`);
            return d === null ? `<c r="${ref}" t="s"><v>${str(c.month)}</v></c>` : `<c r="${ref}" s="${S.month}"><v>${d}</v></c>`;
          }
          return `<c r="${ref}" t="s"${c.bold ? ` s="${S.bold}"` : ''}><v>${str(c.text)}</v></c>`;
        })
        .join('');
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join('');

  const widths = Array.from({ length: nCols }, (_, i) => {
    const given = sheet.widths?.[i];
    if (given) return given;
    const longest = Math.max(0, ...sheet.rows.map((row) => cellLength(row[i])));
    return Math.min(50, Math.max(9, longest + 2));
  });
  const cols = `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`;
  const views = header
    ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
  const filter = header && sheet.rows.length > 1 ? `<autoFilter ref="A1:${colName(nCols - 1)}${sheet.rows.length}"/>` : '';
  return (
    XML_HEAD +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `${views}<sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${rowsXml}</sheetData>${filter}</worksheet>`
  );
}

const STYLES =
  XML_HEAD +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="4"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/><numFmt numFmtId="166" formatCode="0.0#%"/><numFmt numFmtId="167" formatCode="mmm yyyy"/></numFmts>' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>' +
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFE8F1FB"/><bgColor indexed="64"/></patternFill></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="9">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>' +
  '<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

/** The workbook's XML parts, by path inside the zip. */
export function workbookParts(sheets: XSheet[]): [string, string][] {
  if (!sheets.length) sheets = [{ name: 'Hoja1', rows: [] }];
  const taken = new Set<string>();
  const names = sheets.map((s) => sheetName(s.name, taken));
  const strings = new Map<string, number>();
  const sheetFiles = sheets.map((s, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s, strings)]);
  const shared = [...strings.keys()].map((s) => `<si><t xml:space="preserve">${xmlText(s)}</t></si>`).join('');
  return [
    [
      '[Content_Types].xml',
      XML_HEAD +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        sheets
          .map(
            (_, i) =>
              `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join('') +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
        '</Types>',
    ],
    [
      '_rels/.rels',
      XML_HEAD +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
        '</Relationships>',
    ],
    [
      'docProps/core.xml',
      XML_HEAD +
        '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
        '<dc:creator>Cuenta</dc:creator></cp:coreProperties>',
    ],
    [
      'xl/workbook.xml',
      XML_HEAD +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<bookViews><workbookView/></bookViews><sheets>' +
        names.map((n, i) => `<sheet name="${xmlText(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
        '</sheets></workbook>',
    ],
    [
      'xl/_rels/workbook.xml.rels',
      XML_HEAD +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets
          .map(
            (_, i) =>
              `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
          )
          .join('') +
        `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        `<Relationship Id="rId${sheets.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>` +
        '</Relationships>',
    ],
    ['xl/styles.xml', STYLES],
    [
      'xl/sharedStrings.xml',
      XML_HEAD +
        `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.size}" uniqueCount="${strings.size}">${shared}</sst>`,
    ],
    ...sheetFiles,
  ];
}

// --- zip -------------------------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** UTF-8 bytes. TextEncoder is missing on some older Hermes builds, so fall back to a hand-written one. */
function utf8(s: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
  const out: number[] = [];
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
  }
  return Uint8Array.from(out);
}

/** A zip file (deflate) from [path, text] pairs. */
export function zip(files: [string, string][]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  // 1 Jan 2026, 00:00 in DOS format: a fixed date keeps the same data giving the same file.
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const [path, text] of files) {
    const name = utf8(path);
    const raw = utf8(text);
    const data = deflateRaw(raw);
    const crc = crc32(raw);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint16(8, 8, true); // deflate
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);

    const cd = new Uint8Array(46 + name.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 8, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cd.set(name, 46);

    chunks.push(local, data);
    central.push(cd);
    offset += local.length + data.length;
  }
  const cdSize = central.reduce((t, c) => t + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const all = [...chunks, ...central, end];
  const out = new Uint8Array(all.reduce((t, c) => t + c.length, 0));
  let p = 0;
  for (const c of all) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}

/** An .xlsx file, ready to save or share. */
export const buildXlsx = (sheets: XSheet[]): Uint8Array => zip(workbookParts(sheets));

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** iOS type id for the share sheet. */
export const XLSX_UTI = 'org.openxmlformats.spreadsheetml.sheet';
