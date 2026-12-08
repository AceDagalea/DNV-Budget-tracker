import { createContext, useContext } from 'react';
import { StyleSheet } from 'react-native';

export type Palette = {
  bg: string;
  page: string;
  card: string;
  ink: string;
  muted: string;
  line: string;
  pine: string;
  pine2: string;
  onPine: string;
  onPineMuted: string;
  accent: string;
  accentSoft: string;
  save: string;
  saveSoft: string;
  tax: string;
  taxSoft: string;
  /** Saffron dark enough to read as text on light backgrounds (filled in by palette()). */
  taxInk?: string;
  ana: string;
  anaSoft: string;
  ian: string;
  ianSoft: string;
  bar: string;
  onBar: string;
  onBarMuted: string;
  danger: string;
  shadow: string;
};

const pinoLight: Palette = {
  bg: '#EDF2F0',
  page: '#F6F8F7',
  card: '#FFFFFF',
  ink: '#0D2220',
  muted: '#5A6B68',
  line: '#DFE7E4',
  pine: '#0F3D37',
  pine2: '#165249',
  onPine: '#EAF6F2',
  onPineMuted: '#9FC4BB',
  accent: '#FF6A45',
  accentSoft: '#FFE6DE',
  save: '#12A57A',
  saveSoft: '#DBF3EA',
  tax: '#E08A00',
  taxSoft: '#FFF1D6',
  ana: '#3D8EF0',
  anaSoft: '#E1EEFE',
  ian: '#FF6A45',
  ianSoft: '#FFE6DE',
  bar: '#0D2220',
  onBar: '#F2F7F5',
  onBarMuted: '#86A09B',
  danger: '#D33A2C',
  shadow: '#0D2220',
};

const pinoDark: Palette = {
  bg: '#08110F',
  page: '#0D1816',
  card: '#15221F',
  ink: '#E8F2EF',
  muted: '#93A9A4',
  line: '#22332F',
  pine: '#123F39',
  pine2: '#1A5249',
  onPine: '#EAF6F2',
  onPineMuted: '#9FC4BB',
  accent: '#FF7D5C',
  accentSoft: '#3A1F17',
  save: '#3BD09F',
  saveSoft: '#10302A',
  tax: '#FFB23F',
  taxSoft: '#33270F',
  ana: '#6AABFF',
  anaSoft: '#142A45',
  ian: '#FF7D5C',
  ianSoft: '#3A1F17',
  bar: '#1C2D2A',
  onBar: '#F2F7F5',
  onBarMuted: '#86A09B',
  danger: '#FF6B5E',
  shadow: '#000000',
};

export type SchemeId = 'mediterraneo' | 'bandera' | 'azulejo' | 'pino';

/** Spain-inspired colour schemes, each with a light and a dark palette. Pino is the original green look. */
export const SCHEMES: Record<SchemeId, { label: string; hint: string; light: Palette; dark: Palette }> = {
  mediterraneo: {
    label: 'Mediterráneo',
    hint: 'Terracotta, saffron and sea blue',
    light: {
      bg: '#F4EDE3',
      page: '#FAF6F0',
      card: '#FFFFFF',
      ink: '#1D2433',
      muted: '#6E6A63',
      line: '#E9E0D3',
      pine: '#0E3B5C',
      pine2: '#1B5E8C',
      onPine: '#EEF5FB',
      onPineMuted: '#A9C3D8',
      accent: '#D35F3A',
      accentSoft: '#FBE4DA',
      save: '#5E8C3A',
      saveSoft: '#E6EFDB',
      tax: '#E0A100',
      taxSoft: '#FCEFCB',
      ana: '#2E86C1',
      anaSoft: '#DFEDF8',
      ian: '#D35F3A',
      ianSoft: '#FBE4DA',
      bar: '#0E3B5C',
      onBar: '#F4F8FB',
      onBarMuted: '#8EAAC0',
      danger: '#C8321F',
      shadow: '#1D2433',
    },
    dark: {
      bg: '#0D1419',
      page: '#111A21',
      card: '#18232C',
      ink: '#EEF1F4',
      muted: '#9AA7B2',
      line: '#26333E',
      pine: '#12456B',
      pine2: '#1F6596',
      onPine: '#EEF5FB',
      onPineMuted: '#A9C3D8',
      accent: '#EC7A54',
      accentSoft: '#3A2219',
      save: '#8DBB63',
      saveSoft: '#1E2C16',
      tax: '#F2B92E',
      taxSoft: '#33290F',
      ana: '#5AA7DE',
      anaSoft: '#132C40',
      ian: '#EC7A54',
      ianSoft: '#3A2219',
      bar: '#1A2C3B',
      onBar: '#F4F8FB',
      onBarMuted: '#8EAAC0',
      danger: '#FF6B5E',
      shadow: '#000000',
    },
  },
  bandera: {
    label: 'Bandera',
    hint: 'Deep red and gold',
    light: {
      bg: '#F6F3EE',
      page: '#FBF9F6',
      card: '#FFFFFF',
      ink: '#23262B',
      muted: '#6B6A68',
      line: '#E8E2DA',
      pine: '#8E1B1B',
      pine2: '#B5291F',
      onPine: '#FFF4EC',
      onPineMuted: '#F0B9A6',
      accent: '#C42A1F',
      accentSoft: '#FBE1DC',
      save: '#2F855A',
      saveSoft: '#DDF0E5',
      tax: '#D9A21B',
      taxSoft: '#FAEFCF',
      ana: '#3F4C5C',
      anaSoft: '#E4E8EE',
      ian: '#C42A1F',
      ianSoft: '#FBE1DC',
      bar: '#23262B',
      onBar: '#F7F5F2',
      onBarMuted: '#9A9894',
      danger: '#C8321F',
      shadow: '#23262B',
    },
    dark: {
      bg: '#121013',
      page: '#171518',
      card: '#201D21',
      ink: '#F2EEEA',
      muted: '#A39C98',
      line: '#322D30',
      pine: '#7E1A1A',
      pine2: '#A8281F',
      onPine: '#FFF4EC',
      onPineMuted: '#F0B9A6',
      accent: '#E8503F',
      accentSoft: '#3B1A16',
      save: '#4CB57F',
      saveSoft: '#16301F',
      tax: '#EBBA3E',
      taxSoft: '#33290F',
      ana: '#9AA9BC',
      anaSoft: '#262C35',
      ian: '#E8503F',
      ianSoft: '#3B1A16',
      bar: '#2A2629',
      onBar: '#F7F5F2',
      onBarMuted: '#9A9894',
      danger: '#FF6B5E',
      shadow: '#000000',
    },
  },
  azulejo: {
    label: 'Azulejo',
    hint: 'Cobalt tiles with orange',
    light: {
      bg: '#EEF3FB',
      page: '#F7FAFE',
      card: '#FFFFFF',
      ink: '#13203D',
      muted: '#5C6782',
      line: '#DCE5F3',
      pine: '#1C3D9C',
      pine2: '#2F5FD6',
      onPine: '#EEF3FF',
      onPineMuted: '#A9BCEB',
      accent: '#EE7A1E',
      accentSoft: '#FDE8D6',
      save: '#14967A',
      saveSoft: '#D9F2EB',
      tax: '#E0A100',
      taxSoft: '#FBEFCB',
      ana: '#2F5FD6',
      anaSoft: '#DFE7FB',
      ian: '#EE7A1E',
      ianSoft: '#FDE8D6',
      bar: '#132B6E',
      onBar: '#F2F5FF',
      onBarMuted: '#8FA3D6',
      danger: '#C8321F',
      shadow: '#13203D',
    },
    dark: {
      bg: '#0B1020',
      page: '#0F1528',
      card: '#161E36',
      ink: '#EAF0FF',
      muted: '#97A3C2',
      line: '#26304D',
      pine: '#1E3F9E',
      pine2: '#3563DC',
      onPine: '#EEF3FF',
      onPineMuted: '#A9BCEB',
      accent: '#FF9440',
      accentSoft: '#3A2513',
      save: '#35C29F',
      saveSoft: '#11302A',
      tax: '#F2B92E',
      taxSoft: '#33290F',
      ana: '#6E92F2',
      anaSoft: '#18254A',
      ian: '#FF9440',
      ianSoft: '#3A2513',
      bar: '#1A2650',
      onBar: '#F2F5FF',
      onBarMuted: '#8FA3D6',
      danger: '#FF6B5E',
      shadow: '#000000',
    },
  },
  pino: { label: 'Pino', hint: 'The original green', light: pinoLight, dark: pinoDark },
};

export const DEFAULT_SCHEME: SchemeId = 'mediterraneo';

export function palette(scheme: SchemeId | undefined, isDark: boolean): Palette {
  const s = SCHEMES[scheme ?? DEFAULT_SCHEME] ?? SCHEMES[DEFAULT_SCHEME];
  return isDark ? s.dark : { ...s.light, taxInk: darken(s.light.tax, 0.38) };
}

/** Mix a #RRGGBB colour towards black by `amount` (0–1). */
function darken(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 255) * (1 - amount));
  return '#' + [ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** The saffron to use for text: darker in light mode so it passes contrast on white and cream. */
export const taxText = (c: Palette) => c.taxInk ?? c.tax;

/**
 * Plus Jakarta Sans for headings, Inter for body text and money.
 * Inter has true tabular figures, so amounts line up in lists.
 */
export const fonts = {
  display: 'PlusJakartaSans_800ExtraBold',
  displayBold: 'PlusJakartaSans_700Bold',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemi: 'Inter_600SemiBold',
  bodyBold: 'Inter_700Bold',
  bodyHeavy: 'Inter_700Bold',
  /** Big money figures: Inter's tight punctuation keeps "€3,688.50" compact. */
  number: 'Inter_700Bold',
};

/** Spacing scale in points. Use these instead of one-off numbers. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Corner radii. */
export const radius = { sm: 10, md: 14, lg: 20, xl: 24, pill: 999 } as const;

/** Largest text scale for big hero numbers, so very large accessibility text can't break the layout. */
export const MAX_SCALE_BIG = 1.3;

export type Theme = { c: Palette; dark: boolean };

export const ThemeContext = createContext<Theme>({ c: palette(DEFAULT_SCHEME, false), dark: false });
export const useTheme = () => useContext(ThemeContext);

/** Each person's colour, by the order of the incomes: first the scheme's warm colour, second its cool colour, then others. */
export function personColor(c: Palette, index: number): { solid: string; soft: string } {
  if (index === 0) return { solid: c.ian, soft: c.ianSoft };
  if (index === 1) return { solid: c.ana, soft: c.anaSoft };
  const extra = ['#7A5CF0', '#12A57A', '#E0457B', '#0F9BB5'][(index - 2) % 4];
  return { solid: extra, soft: extra + '26' };
}

/** Soft, low shadow plus a hairline edge: reads as a card without looking heavy. */
export const cardShadow = (c: Palette) => ({
  shadowColor: c.shadow,
  shadowOpacity: 0.06,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
  borderWidth: StyleSheet.hairlineWidth,
  borderColor: c.line,
});
