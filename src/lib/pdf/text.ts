/**
 * A small PDF text extractor in plain TypeScript, so a PDF can be read on the phone for free
 * (also in Expo Go). It's built for computer-made PDFs such as the Tax Agency's Modelo 130:
 * it reads text drawn on the pages (with positions) and the values of form fields.
 * A scanned PDF has no text to read, and then this returns nothing.
 *
 * Supports: classic and compressed (object stream) objects, FlateDecode, ToUnicode maps,
 * one- and two-byte fonts, form XObjects, and AcroForm field values.
 */
import { Inflate } from 'pako';

export type TextRun = { page: number; x: number; y: number; size: number; text: string };
export type PdfText = { runs: TextRun[]; fields: { name: string; value: string }[] };

type Ref = { ref: number };
type PdfValue = number | string | boolean | null | Ref | PdfName | PdfValue[] | PdfDict | PdfString;
type PdfName = { name: string };
type PdfString = { bytes: string };
type PdfDict = { dict: Record<string, PdfValue> };
type PdfObject = { value: PdfValue; stream?: string };

const isRef = (v: unknown): v is Ref => !!v && typeof v === 'object' && 'ref' in v;
const isName = (v: unknown): v is PdfName => !!v && typeof v === 'object' && 'name' in v;
const isDict = (v: unknown): v is PdfDict => !!v && typeof v === 'object' && 'dict' in v;
const isStr = (v: unknown): v is PdfString => !!v && typeof v === 'object' && 'bytes' in v;

const WS = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIM = new Set('()<>[]{}/%'.split('').map((c) => c.charCodeAt(0)));

/** Bytes as a "binary string" (one char per byte), the easiest way to scan a PDF. */
function toBinary(bytes: Uint8Array): string {
  let s = '';
  // Small chunks: spreading many thousands of arguments can overflow Hermes' stack on a phone.
  for (let i = 0; i < bytes.length; i += 1024) s += String.fromCharCode(...bytes.subarray(i, i + 1024));
  return s;
}
const toBytes = (s: string) => Uint8Array.from(s, (ch) => ch.charCodeAt(0) & 0xff);

/** A tokenizer over PDF syntax, shared by object bodies and content streams. */
class Lexer {
  constructor(
    private s: string,
    public pos = 0,
  ) {}

  private skip() {
    for (;;) {
      while (this.pos < this.s.length && WS.has(this.s.charCodeAt(this.pos))) this.pos++;
      if (this.s[this.pos] === '%') {
        while (this.pos < this.s.length && this.s[this.pos] !== '\n' && this.s[this.pos] !== '\r') this.pos++;
      } else return;
    }
  }

  /** The next value or operator. Operators come back as `{ op }`. Returns undefined at the end. */
  next(): PdfValue | { op: string } | undefined {
    this.skip();
    if (this.pos >= this.s.length) return undefined;
    const c = this.s[this.pos];
    if (c === '/') {
      let end = ++this.pos;
      while (end < this.s.length && !WS.has(this.s.charCodeAt(end)) && !DELIM.has(this.s.charCodeAt(end))) end++;
      const raw = this.s.slice(this.pos, end);
      this.pos = end;
      return { name: raw.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))) };
    }
    if (c === '(') return { bytes: this.literal() };
    if (c === '<' && this.s[this.pos + 1] === '<') {
      this.pos += 2;
      const dict: Record<string, PdfValue> = {};
      for (;;) {
        this.skip();
        if (this.s.startsWith('>>', this.pos)) {
          this.pos += 2;
          return { dict };
        }
        const key = this.next();
        if (!isName(key)) return { dict };
        const val = this.value();
        dict[key.name] = val ?? null;
      }
    }
    if (c === '<') {
      const end = this.s.indexOf('>', this.pos);
      const hex = this.s.slice(this.pos + 1, end).replace(/[^0-9a-fA-F]/g, '');
      this.pos = end + 1;
      let out = '';
      for (let i = 0; i < hex.length; i += 2) out += String.fromCharCode(parseInt((hex.slice(i, i + 2) + '0').slice(0, 2), 16));
      return { bytes: out };
    }
    if (c === '[') {
      this.pos++;
      const arr: PdfValue[] = [];
      for (;;) {
        this.skip();
        if (this.s[this.pos] === ']') {
          this.pos++;
          return arr;
        }
        if (this.pos >= this.s.length) return arr;
        const v = this.value();
        if (v === undefined) return arr;
        arr.push(v);
      }
    }
    if (c === ']' || c === '>' || c === ')' || c === '{' || c === '}') {
      this.pos++;
      return { op: c };
    }
    let end = this.pos;
    while (end < this.s.length && !WS.has(this.s.charCodeAt(end)) && !DELIM.has(this.s.charCodeAt(end))) end++;
    if (end === this.pos) end++;
    const word = this.s.slice(this.pos, end);
    this.pos = end;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) return Number(word);
    if (word === 'true') return true;
    if (word === 'false') return false;
    if (word === 'null') return null;
    return { op: word };
  }

  /** A value, turning `n g R` into a reference. */
  value(): PdfValue | undefined {
    const v = this.next();
    if (typeof v === 'number' && Number.isInteger(v)) {
      const save = this.pos;
      const g = this.next();
      if (typeof g === 'number') {
        const r = this.next();
        if (r && typeof r === 'object' && 'op' in r && r.op === 'R') return { ref: v };
      }
      this.pos = save;
    }
    if (v && typeof v === 'object' && 'op' in v) return undefined;
    return v as PdfValue;
  }

  private literal(): string {
    let depth = 0;
    let out = '';
    this.pos++;
    while (this.pos < this.s.length) {
      const ch = this.s[this.pos++];
      if (ch === '\\') {
        const n = this.s[this.pos++];
        const map: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };
        if (n in map) out += map[n];
        else if (/[0-7]/.test(n)) {
          let oct = n;
          while (oct.length < 3 && /[0-7]/.test(this.s[this.pos])) oct += this.s[this.pos++];
          out += String.fromCharCode(parseInt(oct, 8) & 0xff);
        } else if (n === '\r') {
          if (this.s[this.pos] === '\n') this.pos++;
        } else if (n !== '\n') out += n;
      } else if (ch === '(') {
        depth++;
        out += ch;
      } else if (ch === ')') {
        if (depth === 0) break;
        depth--;
        out += ch;
      } else out += ch;
    }
    return out;
  }
}

class PdfFile {
  objects = new Map<number, PdfObject>();

  constructor(private s: string) {
    this.scan();
  }

  private scan() {
    const re = /(\d+)\s+(\d+)\s+obj\b/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(this.s))) {
      const num = Number(m[1]);
      const lex = new Lexer(this.s, m.index + m[0].length);
      const value = lex.value() ?? null;
      let stream: string | undefined;
      const after = this.s.slice(lex.pos, lex.pos + 20);
      const sm = /^\s*stream(\r\n|\n|\r)/.exec(after);
      if (sm) {
        const start = lex.pos + sm[0].length;
        // Length can point to an object that comes later, so read it straight from the file.
        let len = isDict(value) ? value.dict.Length : undefined;
        if (isRef(len)) {
          const lm = new RegExp(`(?:^|[^0-9])${len.ref}\\s+0\\s+obj\\s*(\\d+)`).exec(this.s);
          len = lm ? Number(lm[1]) : undefined;
        }
        let end = typeof len === 'number' && this.s.startsWith('endstream', this.skipWs(start + len)) ? start + len : -1;
        if (end < 0) end = this.s.indexOf('endstream', start);
        if (end < 0) end = this.s.length;
        stream = this.s.slice(start, end);
        re.lastIndex = end;
      }
      this.objects.set(num, { value, stream });
    }
    // Objects packed in object streams.
    for (const obj of [...this.objects.values()]) {
      if (!isDict(obj.value) || !isName(obj.value.dict.Type) || obj.value.dict.Type.name !== 'ObjStm') continue;
      const data = this.decode(obj);
      if (!data) continue;
      const n = Number(this.get(obj.value.dict.N));
      const first = Number(this.get(obj.value.dict.First));
      const header = new Lexer(data);
      const entries: [number, number][] = [];
      for (let i = 0; i < n; i++) entries.push([Number(header.next()), Number(header.next())]);
      for (const [num, off] of entries) {
        if (this.objects.has(num)) continue;
        this.objects.set(num, { value: new Lexer(data, first + off).value() ?? null });
      }
    }
  }

  private skipWs(i: number) {
    while (i < this.s.length && WS.has(this.s.charCodeAt(i))) i++;
    return i;
  }

  get(v: PdfValue | undefined, depth = 0): PdfValue | undefined {
    if (isRef(v) && depth < 20) return this.get(this.objects.get(v.ref)?.value, depth + 1);
    return v;
  }

  /** The decoded data of a stream, or undefined for filters this doesn't handle. */
  decode(obj: PdfObject | undefined): string | undefined {
    if (!obj?.stream) return undefined;
    const dict = isDict(obj.value) ? obj.value.dict : {};
    const f = this.get(dict.Filter);
    const filters = (Array.isArray(f) ? f : f ? [f] : []).map((x) => (isName(x) ? x.name : ''));
    let data = obj.stream;
    for (const name of filters) {
      try {
        if (name === 'FlateDecode' || name === 'Fl') data = flate(data);
        else if (name === 'ASCII85Decode' || name === 'A85') data = ascii85(data);
        else if (name === 'ASCIIHexDecode' || name === 'AHx') data = asciiHex(data);
        else return undefined;
      } catch {
        return undefined;
      }
    }
    return data;
  }

  streamOf(v: PdfValue | undefined): string | undefined {
    return isRef(v) ? this.decode(this.objects.get(v.ref)) : undefined;
  }
}

/**
 * The most one compressed stream may grow to. A Modelo 130 page is well under 1 MB; this stops a
 * hostile PDF (a "zip bomb") from filling the phone's memory and crashing the app.
 */
export const MAX_STREAM_BYTES = 16 * 1024 * 1024;

/** pako's inflate, but it gives up once the output passes MAX_STREAM_BYTES. */
function inflateCapped(input: Uint8Array): Uint8Array | undefined {
  const inflator = new Inflate();
  const keep = inflator.onData.bind(inflator);
  let total = 0;
  inflator.onData = (chunk) => {
    total += (chunk as Uint8Array).byteLength;
    if (total > MAX_STREAM_BYTES) throw new Error('Compressed stream too large');
    keep(chunk);
  };
  inflator.push(input);
  if (inflator.err) throw new Error(String(inflator.msg || 'Bad compressed data'));
  return inflator.result as Uint8Array | undefined;
}

/** Inflate, allowing for the stray end-of-line some writers leave before `endstream`. */
function flate(data: string): string {
  for (const d of [data, data.replace(/[\r\n]+$/, '')]) {
    try {
      const out = inflateCapped(toBytes(d));
      if (out) return toBinary(out);
    } catch {
      // try the next
    }
  }
  throw new Error('Bad compressed data');
}

function ascii85(input: string): string {
  const s = input.replace(/\s/g, '').replace(/^<~/, '').replace(/~>.*$/, '');
  let out = '';
  let group: number[] = [];
  const flush = (n: number) => {
    while (group.length < 5) group.push(84);
    let v = 0;
    for (const d of group) v = v * 85 + d;
    const bytes = [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
    out += String.fromCharCode(...bytes.slice(0, n));
    group = [];
  };
  for (const ch of s) {
    if (ch === 'z' && group.length === 0) {
      out += '\0\0\0\0';
      continue;
    }
    const d = ch.charCodeAt(0) - 33;
    if (d < 0 || d > 84) continue;
    group.push(d);
    if (group.length === 5) flush(4);
  }
  if (group.length) flush(group.length - 1);
  return out;
}

function asciiHex(input: string): string {
  const hex = input.replace(/[^0-9a-fA-F]/g, '');
  let out = '';
  for (let i = 0; i < hex.length; i += 2) out += String.fromCharCode(parseInt((hex.slice(i, i + 2) + '0').slice(0, 2), 16));
  return out;
}

/** How to turn a font's byte codes into text. */
type Font = { twoByte: boolean; map: Map<number, string> | null };

function parseCMap(data: string): Map<number, string> {
  const map = new Map<number, string>();
  const hexToStr = (h: string) => {
    let out = '';
    for (let i = 0; i + 4 <= h.length; i += 4) out += String.fromCharCode(parseInt(h.slice(i, i + 4), 16));
    if (h.length === 2) out = String.fromCharCode(parseInt(h, 16));
    return out;
  };
  for (const block of data.split('beginbfchar').slice(1)) {
    const body = block.split('endbfchar')[0];
    for (const m of body.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) map.set(parseInt(m[1], 16), hexToStr(m[2]));
  }
  for (const block of data.split('beginbfrange').slice(1)) {
    const body = block.split('endbfrange')[0];
    for (const m of body.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<([0-9a-fA-F]+)>|\[([^\]]*)\])/g)) {
      const lo = parseInt(m[1], 16);
      const hi = parseInt(m[2], 16);
      if (hi - lo > 65535) continue;
      if (m[4] !== undefined) {
        const base = hexToStr(m[4]);
        for (let code = lo; code <= hi; code++)
          map.set(code, base.slice(0, -1) + String.fromCharCode(base.charCodeAt(base.length - 1) + (code - lo)));
      } else {
        const items = [...(m[5] ?? '').matchAll(/<([0-9a-fA-F]*)>/g)].map((x) => hexToStr(x[1]));
        items.forEach((t, i) => map.set(lo + i, t));
      }
    }
  }
  return map;
}

function decodeText(bytes: string, font: Font | undefined): string {
  if (!font) return bytes;
  let out = '';
  const step = font.twoByte ? 2 : 1;
  for (let i = 0; i + step <= bytes.length; i += step) {
    const code = step === 2 ? (bytes.charCodeAt(i) << 8) | bytes.charCodeAt(i + 1) : bytes.charCodeAt(i);
    const mapped = font.map?.get(code);
    out += mapped ?? (font.twoByte ? '' : String.fromCharCode(code));
  }
  return out;
}

type Matrix = [number, number, number, number, number, number];
const mul = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];
const ID: Matrix = [1, 0, 0, 1, 0, 0];

/** Extract text runs (with positions) and form field values from a PDF. */
/** Bigger than any Modelo 130 (about 100 KB). Larger files are refused rather than parsed. */
export const MAX_PDF_BYTES = 20 * 1024 * 1024;

export function extractPdfText(bytes: Uint8Array): PdfText {
  if (bytes.length > MAX_PDF_BYTES) throw new Error('PDF too large');
  const s = toBinary(bytes);
  if (!s.startsWith('%PDF')) throw new Error('Not a PDF');
  const pdf = new PdfFile(s);
  const runs: TextRun[] = [];
  const fontCache = new Map<string, Font>();

  const loadFont = (v: PdfValue | undefined): Font | undefined => {
    const key = isRef(v) ? `r${v.ref}` : undefined;
    if (key && fontCache.has(key)) return fontCache.get(key);
    const fd = pdf.get(v);
    if (!isDict(fd)) return undefined;
    const sub = pdf.get(fd.dict.Subtype);
    const twoByte = isName(sub) && sub.name === 'Type0';
    const cmap = pdf.streamOf(fd.dict.ToUnicode);
    const font: Font = { twoByte, map: cmap ? parseCMap(cmap) : null };
    if (key) fontCache.set(key, font);
    return font;
  };

  const runContent = (content: string, resources: PdfValue | undefined, page: number, base: Matrix, depth: number) => {
    const res = pdf.get(resources);
    const fonts = isDict(res) ? pdf.get(res.dict.Font) : undefined;
    const xobjects = isDict(res) ? pdf.get(res.dict.XObject) : undefined;
    const lex = new Lexer(content);
    const stack: PdfValue[] = [];
    let ctm: Matrix = base;
    const saved: Matrix[] = [];
    let tm: Matrix = ID;
    let tlm: Matrix = ID;
    let font: Font | undefined;
    let size = 10;
    let leading = 0;

    const show = (text: string) => {
      if (!text) return;
      const m = mul(tm, ctm);
      runs.push({ page, x: m[4], y: m[5], size: Math.abs(size * (m[3] || m[0] || 1)), text });
      // Move roughly past the text so the next run on the line is placed after it.
      tm = mul([1, 0, 0, 1, text.length * size * 0.5, 0], tm);
    };

    for (let guard = 0; guard < 2_000_000; guard++) {
      const t = lex.next();
      if (t === undefined) break;
      if (!(t && typeof t === 'object' && 'op' in t)) {
        stack.push(t as PdfValue);
        continue;
      }
      const op = t.op;
      const num = (i: number) => Number(stack[stack.length - i]) || 0;
      switch (op) {
        case 'q':
          saved.push(ctm);
          break;
        case 'Q':
          ctm = saved.pop() ?? base;
          break;
        case 'cm':
          ctm = mul([num(6), num(5), num(4), num(3), num(2), num(1)], ctm);
          break;
        case 'BT':
          tm = tlm = ID;
          break;
        case 'Tf':
          size = num(1);
          if (isDict(fonts)) {
            const nm = stack[stack.length - 2];
            if (isName(nm)) font = loadFont(fonts.dict[nm.name]);
          }
          break;
        case 'TL':
          leading = num(1);
          break;
        case 'Td':
          tlm = mul([1, 0, 0, 1, num(2), num(1)], tlm);
          tm = tlm;
          break;
        case 'TD':
          leading = -num(1);
          tlm = mul([1, 0, 0, 1, num(2), num(1)], tlm);
          tm = tlm;
          break;
        case 'Tm':
          tlm = tm = [num(6), num(5), num(4), num(3), num(2), num(1)];
          break;
        case 'T*':
          tlm = mul([1, 0, 0, 1, 0, -leading], tlm);
          tm = tlm;
          break;
        case 'Tj':
        case "'":
        case '"': {
          if (op !== 'Tj') {
            tlm = mul([1, 0, 0, 1, 0, -leading], tlm);
            tm = tlm;
          }
          const v = stack[stack.length - 1];
          if (isStr(v)) show(decodeText(v.bytes, font));
          break;
        }
        case 'TJ': {
          const arr = stack[stack.length - 1];
          if (Array.isArray(arr)) {
            let text = '';
            for (const part of arr) {
              if (isStr(part)) text += decodeText(part.bytes, font);
              else if (typeof part === 'number' && part < -200) text += ' '; // a wide gap is a space
            }
            show(text);
          }
          break;
        }
        case 'Do': {
          const nm = stack[stack.length - 1];
          if (depth < 6 && isName(nm) && isDict(xobjects)) {
            const ref = xobjects.dict[nm.name];
            const xo = isRef(ref) ? pdf.objects.get(ref.ref) : undefined;
            const xd = xo && isDict(xo.value) ? xo.value.dict : undefined;
            const sub = xd ? pdf.get(xd.Subtype) : undefined;
            if (xd && isName(sub) && sub.name === 'Form') {
              const data = pdf.decode(xo);
              const mx = pdf.get(xd.Matrix);
              const fm = (Array.isArray(mx) && mx.length === 6 ? mx.map(Number) : ID) as Matrix;
              if (data) runContent(data, xd.Resources ?? resources, page, mul(fm, ctm), depth + 1);
            }
          }
          break;
        }
        case 'BI': {
          // Skip inline image data.
          const end = content.indexOf('EI', lex.pos);
          lex.pos = end < 0 ? content.length : end + 2;
          break;
        }
      }
      stack.length = 0;
    }
  };

  // Pages in document order: follow the page tree from the catalog, else take Page objects in file order.
  const pages: PdfDict[] = [];
  const walk = (v: PdfValue | undefined, inherited: PdfValue | undefined, depth: number) => {
    const node = pdf.get(v);
    if (!isDict(node) || depth > 30) return;
    const type = pdf.get(node.dict.Type);
    const res = node.dict.Resources ?? inherited;
    if (isName(type) && type.name === 'Pages') {
      const kids = pdf.get(node.dict.Kids);
      if (Array.isArray(kids)) kids.forEach((k) => walk(k, res, depth + 1));
    } else pages.push({ dict: { ...node.dict, Resources: res ?? null } });
  };
  const catalog = [...pdf.objects.values()].find((o) => isDict(o.value) && isName(o.value.dict.Type) && o.value.dict.Type.name === 'Catalog');
  if (catalog && isDict(catalog.value)) walk(catalog.value.dict.Pages, undefined, 0);
  if (!pages.length)
    for (const o of pdf.objects.values())
      if (isDict(o.value) && isName(o.value.dict.Type) && o.value.dict.Type.name === 'Page') pages.push(o.value);

  pages.forEach((p, i) => {
    const contents = pdf.get(p.dict.Contents);
    const parts = Array.isArray(contents) ? contents : [p.dict.Contents];
    const data = parts.map((c) => pdf.streamOf(c as PdfValue) ?? '').join('\n');
    if (data) runContent(data, p.dict.Resources, i, ID, 0);
  });

  // Form fields (an interactive PDF keeps typed values here, not on the page).
  const fields: { name: string; value: string }[] = [];
  for (const o of pdf.objects.values()) {
    if (!isDict(o.value)) continue;
    const t = pdf.get(o.value.dict.T);
    const v = pdf.get(o.value.dict.V);
    if (isStr(t) && isStr(v)) fields.push({ name: pdfString(t.bytes), value: pdfString(v.bytes) });
  }
  return { runs, fields };
}

/** A PDF text string: UTF-16BE with a byte order mark, or one byte per character. */
function pdfString(b: string): string {
  if (b.charCodeAt(0) === 0xfe && b.charCodeAt(1) === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < b.length; i += 2) out += String.fromCharCode((b.charCodeAt(i) << 8) | b.charCodeAt(i + 1));
    return out;
  }
  return b;
}

export type TextLine = { page: number; y: number; cells: { x: number; text: string; size: number }[]; text: string };

/** Group runs into lines, top to bottom, each line's pieces left to right. */
export function linesOf(runs: TextRun[]): TextLine[] {
  const sorted = [...runs].filter((r) => r.text.trim()).sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
  const lines: TextLine[] = [];
  for (const r of sorted) {
    const last = lines[lines.length - 1];
    const cell = { x: r.x, text: r.text, size: r.size };
    if (last && last.page === r.page && Math.abs(last.y - r.y) <= Math.max(2, r.size * 0.4)) last.cells.push(cell);
    else lines.push({ page: r.page, y: r.y, cells: [cell], text: '' });
  }
  for (const l of lines) {
    l.cells.sort((a, b) => a.x - b.x);
    // Pieces drawn right next to each other (one character at a time, say) join without a space.
    l.text = l.cells.reduce((out, c, i) => {
      if (i === 0) return c.text;
      const prev = l.cells[i - 1];
      const gap = c.x - (prev.x + prev.text.length * prev.size * 0.5);
      // The width guess is rough for long runs, so a word followed by a number in a separate
      // run (a label then its box number) always gets a space. Single letters drawn one by one don't.
      const boundary = prev.text.length > 1 && /[^\d\s]$/.test(prev.text) && /^\d/.test(c.text);
      return out + (gap > prev.size * 0.3 || boundary || /\s$/.test(out) ? ' ' : '') + c.text;
    }, '').replace(/\s+/g, ' ').trim();
  }
  return lines;
}
