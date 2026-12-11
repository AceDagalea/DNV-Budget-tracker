/**
 * Turning a receipt line ("LECHE ENT. HACEND. 6X1L") into a product that can be compared across shops:
 * a key that ignores brand, case, accents, abbreviations and pack size, a readable label, and the
 * size, so prices can be compared per litre, per kg or per unit. No React Native imports.
 */

export type Basis = 'l' | 'kg' | 'each' | 'item';

export type ParsedName = {
  /** Words that identify the product, sorted, e.g. "entera leche". */
  key: string;
  /** The same words in reading order, e.g. "Leche entera". */
  label: string;
  /** Litres or kg in one item, or units in a pack, when the name says. */
  size?: { basis: 'l' | 'kg' | 'each'; amount: number };
};

/** Shortenings Spanish tills print, written out. */
const ABBREV: Record<string, string> = {
  ent: 'entera',
  enter: 'entera',
  semid: 'semidesnatada',
  semidesn: 'semidesnatada',
  semidesnat: 'semidesnatada',
  desn: 'desnatada',
  desnat: 'desnatada',
  ac: 'aceite',
  ace: 'aceite',
  aceit: 'aceite',
  oliv: 'oliva',
  vir: 'virgen',
  virg: 'virgen',
  ext: 'extra',
  ex: 'extra',
  yog: 'yogur',
  yogurt: 'yogur',
  nat: 'natural',
  pech: 'pechuga',
  poll: 'pollo',
  tom: 'tomate',
  frit: 'frito',
  hue: 'huevo',
  choc: 'chocolate',
  galle: 'galleta',
  mantequ: 'mantequilla',
  mant: 'mantequilla',
  zum: 'zumo',
  nar: 'naranja',
  natur: 'natural',
  griego: 'griego',
  integ: 'integral',
  detergen: 'detergente',
  deterg: 'detergente',
  papel: 'papel',
  hig: 'higienico',
};

/** Words that don't say what the product is: shop brands, packaging and filler. */
const DROP = new Set(
  (
    'de del la el los las con y en al a para por ' +
    'hacendado hacend milbona deliplus bosque verde carrefour dia alteza pascual central lechera asturiana puleva ' +
    'eroski consum auchan alcampo lidl aldi mercadona classic favorit nuestra selecci seleccion bonarea ' +
    'pack bandeja band botella bot brick lata bolsa envase tarrina paquete pq ud uds unidad unidades u'
  ).split(' '),
);

/** Small words kept in the label but not in the key. */
const FILLER = new Set('de del la el los las con y en al a para por'.split(' '));

const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const num = (s: string) => Number(s.replace(',', '.'));

function toBase(amount: number, unit: string): { basis: 'l' | 'kg'; amount: number } | undefined {
  const u = unit.toLowerCase();
  if (u === 'kg') return { basis: 'kg', amount };
  if (u === 'g' || u === 'gr' || u === 'grs') return { basis: 'kg', amount: amount / 1000 };
  if (u === 'l' || u === 'lt' || u === 'litro' || u === 'litros') return { basis: 'l', amount };
  if (u === 'ml') return { basis: 'l', amount: amount / 1000 };
  if (u === 'cl') return { basis: 'l', amount: amount / 100 };
  return undefined;
}

const UNIT = String.raw`(kg|grs|gr|g|litros|litro|lt|l|ml|cl)\b`;

/** Read a product name: its key, label and size. */
export function parseName(raw: string): ParsedName {
  let s = strip(raw.toLowerCase());
  let size: ParsedName['size'];

  const multi = new RegExp(String.raw`(\d{1,3})\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*${UNIT}`).exec(s);
  const single = new RegExp(String.raw`(\d+(?:[.,]\d+)?)\s*${UNIT}`).exec(s);
  const pack = /(?:\b|^)[x×]\s*(\d{1,3})\b|\b(\d{1,3})\s*(?:uds?|unidades|u)\b/.exec(s);
  if (multi) {
    const b = toBase(num(multi[2]), multi[3]);
    if (b) size = { basis: b.basis, amount: b.amount * Number(multi[1]) };
    s = s.replace(multi[0], ' ');
  } else if (single) {
    const b = toBase(num(single[1]), single[2]);
    if (b) size = b;
    s = s.replace(single[0], ' ');
  }
  if (pack) {
    const n = Number(pack[1] ?? pack[2]);
    if (!size && n >= 2) size = { basis: 'each', amount: n };
    s = s.replace(pack[0], ' ');
  }
  if (size && !(size.amount > 0)) size = undefined;

  const words: string[] = [];
  /** For the label: the same words, with plurals and small words like "de" kept, so it reads naturally. */
  const shown: string[] = [];
  for (let w of s.split(/[^a-zñ]+/)) {
    if (!w) continue;
    w = ABBREV[w] ?? w;
    // "semi desnatada" printed as two words.
    if (w === 'desnatada' && shown[shown.length - 1] === 'semi') {
      shown[shown.length - 1] = 'semidesnatada';
      words[words.length - 1] = 'semidesnatada';
      continue;
    }
    if (FILLER.has(w)) {
      if (shown.length) shown.push(w);
      continue;
    }
    if (DROP.has(w) || w.length < 2) continue;
    shown.push(w);
    // Plural to singular, so "huevos" and "huevo" match.
    if (w.length > 4 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
    if (!words.includes(w)) words.push(w);
  }
  // No filler left dangling where a brand was dropped ("Aceite de" from "Aceite de Hacendado").
  while (shown.length && FILLER.has(shown[shown.length - 1])) shown.pop();
  for (let i = shown.length - 1; i > 0; i--) if (FILLER.has(shown[i]) && FILLER.has(shown[i - 1])) shown.splice(i, 1);
  const label = shown.length ? shown.join(' ') : strip(raw.toLowerCase()).trim();
  return {
    key: [...words].sort().join(' ') || label,
    label: label.charAt(0).toUpperCase() + label.slice(1),
    size,
  };
}

/**
 * How alike two product keys are, from 0 to 1: shared words over all words, where a word also
 * matches a longer word it starts ("choc" and "chocolate").
 */
export function similarity(a: string, b: string): number {
  const A = a.split(' ').filter(Boolean);
  const B = b.split(' ').filter(Boolean);
  if (!A.length || !B.length) return 0;
  const same = (x: string, y: string) => x === y || (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x)));
  const shared = A.filter((x) => B.some((y) => same(x, y))).length;
  return shared / (A.length + B.length - shared);
}

/** One spelling for each shop: "MERCADONA, S.A." and "mercadona" are both "Mercadona". */
const SHOPS = [
  'Mercadona',
  'Lidl',
  'Carrefour',
  'Aldi',
  'Consum',
  'Eroski',
  'Alcampo',
  'Hipercor',
  'El Corte Inglés',
  'Ahorramas',
  'Bonpreu',
  'Gadis',
  'Froiz',
  'Caprabo',
  'Condis',
  'Spar',
  'Masymas',
  'BonÀrea',
  'Dia',
];
export function shopName(raw: string): string {
  const s = strip(raw.toLowerCase());
  const known = SHOPS.find((k) => new RegExp(`\\b${strip(k.toLowerCase())}\\b`).test(s));
  if (known) return known;
  const clean = raw
    .replace(/,?\s*s\.?\s*[al]\.?\s*u?\.?$/i, '')
    .trim()
    .toLowerCase();
  return clean.replace(/(^|\s)\S/g, (m) => m.toUpperCase());
}
