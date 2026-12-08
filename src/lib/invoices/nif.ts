/**
 * Spanish tax id checks: DNI and NIE (control letter, mod 23) and CIF/NIF of entities (control
 * digit or letter). Foreign ids are only checked for being non-empty.
 */
const LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE';

export function normalizeTaxId(id: string): string {
  return id.toUpperCase().replace(/[\s.-]/g, '');
}

export type TaxIdKind = 'dni' | 'nie' | 'cif' | 'invalid';

export function spanishTaxIdKind(raw: string): TaxIdKind {
  const id = normalizeTaxId(raw);
  if (/^\d{8}[A-Z]$/.test(id)) return LETTERS[Number(id.slice(0, 8)) % 23] === id[8] ? 'dni' : 'invalid';
  // K, L and M ids follow the DNI rule on their 7 digits.
  if (/^[KLM]\d{7}[A-Z]$/.test(id)) return LETTERS[Number(id.slice(1, 8)) % 23] === id[8] ? 'dni' : 'invalid';
  if (/^[XYZ]\d{7}[A-Z]$/.test(id)) {
    const n = Number('XYZ'.indexOf(id[0]) + id.slice(1, 8));
    return LETTERS[n % 23] === id[8] ? 'nie' : 'invalid';
  }
  if (/^[ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]$/.test(id)) {
    const digits = id.slice(1, 8);
    let even = 0;
    let odd = 0;
    for (let i = 0; i < 7; i++) {
      const d = Number(digits[i]);
      if (i % 2 === 1) even += d;
      else {
        const x = d * 2;
        odd += Math.floor(x / 10) + (x % 10);
      }
    }
    const control = (10 - ((even + odd) % 10)) % 10;
    const letter = 'JABCDEFGHI'[control];
    const last = id[8];
    // Some entity types must use a letter, some a digit; either is accepted when it matches.
    return last === String(control) || last === letter ? 'cif' : 'invalid';
  }
  return 'invalid';
}

export const isValidSpanishTaxId = (id: string) => spanishTaxIdKind(id) !== 'invalid';

/** EU member states (ISO codes), for place-of-supply rules. Greece's VAT prefix is EL but its ISO code is GR. */
export const EU_COUNTRIES = [
  'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT',
  'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK',
];

export const isEu = (country: string) => EU_COUNTRIES.includes(country.toUpperCase());
