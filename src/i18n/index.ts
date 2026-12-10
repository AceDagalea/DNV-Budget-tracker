/**
 * App language. Text is written in English in the code and wrapped in tr(); Spanish comes from the
 * ./es dictionary, keyed by the English text. Missing entries fall back to English.
 * Placeholders: tr('Due {date}', { date }) .
 */
import { ES } from './es';
import { ES_BUDGETS } from './es-budgets';
import { ES_FUNDS } from './es-funds';
import { ES_SYNC } from './es-sync';

export type Lang = 'es' | 'en';

let current: Lang = 'en';

/** The phone's language: Spanish for es/ca/gl/eu phones, English otherwise. */
export function deviceLanguage(): Lang {
  try {
    // Loaded lazily so plain unit tests don't need the native module.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getLocales } = require('expo-localization') as typeof import('expo-localization');
    const code = getLocales()[0]?.languageCode ?? 'en';
    return ['es', 'ca', 'gl', 'eu'].includes(code) ? 'es' : 'en';
  } catch {
    return 'en';
  }
}

export function setLanguage(lang: Lang) {
  current = lang;
}

export const getLanguage = (): Lang => current;

export function tr(text: string, vars?: Record<string, string | number>): string {
  const s = current === 'es' ? ES[text] ?? ES_SYNC[text] ?? ES_BUDGETS[text] ?? ES_FUNDS[text] ?? text : text;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
}

const MONTHS = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
};

/** Month name in the app language (lower case in Spanish, as written mid-sentence). */
export const monthName = (m: number) => MONTHS[current][m - 1];

/** "8 December 2026" / "8 de diciembre de 2026". */
export function longDate(iso: string): string {
  const d = Number(iso.slice(8, 10));
  const m = Number(iso.slice(5, 7));
  const y = iso.slice(0, 4);
  return current === 'es' ? `${d} de ${monthName(m)} de ${y}` : `${d} ${monthName(m)} ${y}`;
}

/** "8 Dec" / "8 dic". */
export function shortDay(iso: string): string {
  const d = Number(iso.slice(8, 10));
  const m = Number(iso.slice(5, 7));
  return `${d} ${monthName(m).slice(0, 3)}`;
}
