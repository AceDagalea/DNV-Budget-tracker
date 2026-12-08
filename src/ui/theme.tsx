import { createContext, useContext } from 'react';

import { colors as cuenta, fonts as cuentaFonts, shape } from './cuenta-theme';

/**
 * The app's colours by role. Every value comes from cuenta-theme.ts, the single source of truth.
 * The few roles the theme file doesn't cover (success green, error red, tints) are marked "extra"
 * and were picked to pass WCAG AA on white and on Cal.
 */
export type Palette = {
  /** App background (Cal). */
  page: string;
  card: string;
  ink: string;
  muted: string;
  line: string;
  divider: string;
  /** Main blue hero card (Azulejo). */
  pine: string;
  onPine: string;
  onPineMuted: string;
  /** Small coloured text and links (Teja text). */
  accent: string;
  accentSoft: string;
  /** Icons (Teja). */
  icon: string;
  /** Primary buttons (Tinta). */
  primary: string;
  /** Selected state: 2px Azulejo border on this background. */
  selected: string;
  selectedBg: string;
  /** Key call to action: + button, active nav item (Azafrán). */
  cta: string;
  onCta: string;
  save: string;
  saveSoft: string;
  /** Tax fill colour (Azafrán) and the dark version used for tax text. */
  tax: string;
  taxSoft: string;
  taxInk: string;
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

export const CUENTA: Palette = {
  page: cuenta.cal,
  card: cuenta.surface,
  ink: cuenta.ink,
  muted: cuenta.textMuted,
  line: cuenta.border,
  divider: cuenta.divider,
  pine: cuenta.cobalt,
  onPine: '#FFFFFF',
  onPineMuted: cuenta.onCobaltMuted,
  accent: cuenta.tejaText,
  accentSoft: '#F8E6DF', // extra: Teja tint
  icon: cuenta.teja,
  primary: cuenta.ink,
  selected: cuenta.cobalt,
  selectedBg: cuenta.selectedBg,
  cta: cuenta.saffron,
  onCta: cuenta.ink,
  save: '#1E7A46', // extra: success green, 5.3:1 on white
  saveSoft: '#E3F1E8', // extra
  tax: cuenta.saffron,
  taxSoft: '#FDF1D6', // extra: saffron tint
  taxInk: '#8A6100', // extra: saffron dark enough for text, 5.5:1 on white
  ian: cuenta.teja,
  ianSoft: '#F8E6DF',
  ana: cuenta.cobalt,
  anaSoft: cuenta.selectedBg,
  bar: cuenta.ink,
  onBar: '#FFFFFF',
  onBarMuted: cuenta.navMuted,
  danger: '#B3261E', // extra: error red, 6.5:1 on white
  shadow: cuenta.ink,
};

/** The saffron to use for text. */
export const taxText = (c: Palette) => c.taxInk;

/** Manrope 700 for titles, card headings and big amounts; Instrument Sans for everything else. */
export const fonts = {
  display: cuentaFonts.display,
  displayBold: cuentaFonts.display,
  body: cuentaFonts.regular,
  bodyMedium: 'InstrumentSans_500Medium',
  bodySemi: cuentaFonts.semibold,
  bodyBold: cuentaFonts.bold,
  bodyHeavy: cuentaFonts.bold,
  /** Big money figures. */
  number: cuentaFonts.display,
};

/** Spacing scale in points. Use these instead of one-off numbers. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Corner radii. */
export const radius = { sm: 10, md: shape.radiusControl, lg: shape.radiusCard, xl: shape.radiusCard, pill: 999 } as const;

/** Smallest height of anything tappable. */
export const TAP_MIN = shape.tapMin;

/** Largest text scale for big hero numbers, so very large accessibility text can't break the layout. */
export const MAX_SCALE_BIG = 1.3;

/** Settings > Text size. */
export const TEXT_SCALES = { standard: 1, large: 1.15, larger: 1.3 } as const;
export type TextSize = keyof typeof TEXT_SCALES;

export type Theme = { c: Palette; scale: number };

export const ThemeContext = createContext<Theme>({ c: CUENTA, scale: 1 });
export const useTheme = () => useContext(ThemeContext);

/** Each person's colour, by the order of the incomes: Teja first, Azulejo second, then others. */
export function personColor(c: Palette, index: number): { solid: string; soft: string; text: string } {
  // `text` is the person's colour dark enough to read on `soft` (WCAG AA).
  if (index === 0) return { solid: c.ian, soft: c.ianSoft, text: c.accent };
  if (index === 1) return { solid: c.ana, soft: c.anaSoft, text: c.ana };
  const extra = ['#6A4BD6', '#1E7A46', '#B8336A', '#0E7490'][(index - 2) % 4];
  return { solid: extra, soft: extra + '1F', text: extra };
}

/** White card edge: 1px border plus a very soft shadow (cuenta-theme card). */
export const cardShadow = (c: Palette) => ({
  shadowColor: c.shadow,
  shadowOpacity: 0.06,
  shadowRadius: 3,
  shadowOffset: { width: 0, height: 1 },
  elevation: 1,
  borderWidth: 1,
  borderColor: c.line,
});
