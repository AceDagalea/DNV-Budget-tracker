// Amounts are stored as whole cents to avoid floating point errors.

/** Privacy mode: when on, every amount on screen shows as dots. Documents and exports are not affected. */
let amountsHidden = false;
export const setAmountsHidden = (v: boolean) => {
  amountsHidden = v;
};
export const areAmountsHidden = () => amountsHidden;
const MASK = '••••';

export type Cents = number;

/** Parse user input like "1.234,56", "1234.56", "€ 45" or "45,5" into cents. Returns null if invalid. */
export function parseAmount(input: string): Cents | null {
  let s = input.replace(/[€\s]/g, '');
  if (s === '') return null;
  if (s.startsWith('-')) return null;

  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    // Whichever comes last is the decimal separator; the other groups thousands.
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lastComma > -1 || lastDot > -1) {
    // Only one kind of separator. Several of them, or exactly three digits after it
    // ("1,234" / "1.234"), means it groups thousands. Otherwise it's the decimal point ("45,50").
    const sep = lastComma > -1 ? ',' : '.';
    const count = s.split(sep).length - 1;
    const decimals = s.length - s.lastIndexOf(sep) - 1;
    s = count > 1 || decimals === 3 ? s.split(sep).join('') : s.replace(sep, '.');
  }

  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  return Number(whole) * 100 + Number((frac + '00').slice(0, 2));
}

/** Like parseAmount, but a leading minus is allowed: "-1,50" is -150. */
export function parseSignedAmount(input: string): Cents | null {
  const t = input.trim();
  const neg = t.startsWith('-') || t.startsWith('−');
  const v = parseAmount(neg ? t.slice(1) : t);
  return v === null ? null : neg ? -v : v;
}

/** Space between the number and €, non-breaking so the € never wraps onto its own line (as Intl es-ES does). */
const NBSP = '\u00A0';

/**
 * Format cents as euros, always the Spanish way (the Cuenta brand rule), in every language:
 * 123456 -> "1.234,56 €", -500 -> "-5,00 €".
 * Same output as Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }), except that 4-digit
 * amounts get their dot too ("1.284,56 €"): Spanish Intl leaves it out (1284,56 €).
 */
export function formatEuro(cents: Cents): string {
  if (amountsHidden) return `${MASK}${NBSP}€`;
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const whole = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const frac = (abs % 100).toString().padStart(2, '0');
  return `${sign}${whole},${frac}${NBSP}€`;
}

/** Short euro amount for tight spaces, whole euros: 42000 -> "420 €", 123456 -> "1,2k €", -8000 -> "-80 €". */
export function formatEuroShort(cents: Cents): string {
  if (amountsHidden) return `••${NBSP}€`;
  const sign = cents < 0 ? '-' : '';
  const euros = Math.round(Math.abs(cents) / 100);
  if (euros < 1000) return `${sign}${euros}${NBSP}€`;
  const k = euros / 1000;
  const n = k < 10 ? k.toFixed(1).replace(/\.0$/, '') : String(Math.round(k));
  return `${sign}${n.replace('.', ',')}k${NBSP}€`;
}

/** Cents to a plain editable string, e.g. 4550 -> "45.50". */
export function centsToInput(cents: Cents): string {
  return (cents / 100).toFixed(2);
}

/** Cents as keypad text: whole euros stay whole ("86"), anything with cents keeps both digits ("86,40", never "86,4"). */
export function centsToKeypad(cents: number): string {
  const s = (cents / 100).toFixed(2).replace('.', ',');
  return s.endsWith(',00') ? s.slice(0, -3) : s;
}

/** Keypad text for display, with thousands grouped the Spanish way: "1234,5" -> "1.234,5". */
export function keypadDisplay(amount: string): string {
  const [whole, dec] = (amount || '0').split(',');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return dec === undefined ? grouped : `${grouped},${dec}`;
}
