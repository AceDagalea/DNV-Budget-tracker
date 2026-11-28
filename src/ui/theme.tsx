import { createContext, useContext } from 'react';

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

export const light: Palette = {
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

export const dark: Palette = {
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

export const fonts = {
  display: 'BricolageGrotesque_800ExtraBold',
  displayBold: 'BricolageGrotesque_700Bold',
  body: 'Manrope_500Medium',
  bodySemi: 'Manrope_600SemiBold',
  bodyBold: 'Manrope_700Bold',
  bodyHeavy: 'Manrope_800ExtraBold',
};

export type Theme = { c: Palette; dark: boolean };

export const ThemeContext = createContext<Theme>({ c: light, dark: false });
export const useTheme = () => useContext(ThemeContext);

/** Each person's colour, by the order of the incomes: first coral, second sky blue, then others. */
export function personColor(c: Palette, index: number): { solid: string; soft: string } {
  if (index === 0) return { solid: c.ian, soft: c.ianSoft };
  if (index === 1) return { solid: c.ana, soft: c.anaSoft };
  const extra = ['#7A5CF0', '#12A57A', '#E0457B', '#0F9BB5'][(index - 2) % 4];
  return { solid: extra, soft: extra + '26' };
}

export const cardShadow = (c: Palette) => ({
  shadowColor: c.shadow,
  shadowOpacity: 0.08,
  shadowRadius: 16,
  shadowOffset: { width: 0, height: 8 },
  elevation: 3,
});
