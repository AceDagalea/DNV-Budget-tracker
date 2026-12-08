// Cuenta theme for React Native / Expo
// Fonts: npx expo install @expo-google-fonts/manrope @expo-google-fonts/instrument-sans expo-font
// then load Manrope_700Bold, InstrumentSans_400Regular, InstrumentSans_600SemiBold, InstrumentSans_700Bold with useFonts().

export const colors = {
  ink: '#1B1F3B',
  cobalt: '#1F4FD1',
  saffron: '#F2B233',
  teja: '#C8462C',
  tejaText: '#B23E25',
  cal: '#F4EFE6',
  surface: '#FFFFFF',
  border: '#E2DBCD',
  divider: '#ECE6DA',
  textMuted: '#3C4060',
  onCobaltMuted: '#DCE4FB',
  selectedBg: '#EEF2FD',
  navMuted: '#C9C6D6',
} as const;

export const fonts = {
  display: 'Manrope_700Bold',
  regular: 'InstrumentSans_400Regular',
  semibold: 'InstrumentSans_600SemiBold',
  bold: 'InstrumentSans_700Bold',
} as const;

// Settings > Text size multiplies every size: 1, 1.15 or 1.3
export const makeType = (scale = 1) => ({
  pageKicker: { fontFamily: fonts.semibold, fontSize: 14 * scale, lineHeight: 20 * scale, color: colors.tejaText },
  pageTitle: { fontFamily: fonts.display, fontSize: 40 * scale, lineHeight: 46 * scale, letterSpacing: -0.8, color: colors.ink },
  h2: { fontFamily: fonts.display, fontSize: 22 * scale, lineHeight: 28 * scale, color: colors.ink },
  amount: { fontFamily: fonts.display, fontSize: 48 * scale, lineHeight: 54 * scale },
  body: { fontFamily: fonts.regular, fontSize: 16 * scale, lineHeight: 24 * scale, color: colors.ink },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 16 * scale, lineHeight: 22 * scale, color: colors.ink },
  muted: { fontFamily: fonts.regular, fontSize: 15 * scale, lineHeight: 20 * scale, color: colors.textMuted },
  navLabel: { fontFamily: fonts.semibold, fontSize: 12 * scale },
  number: { fontVariant: ['tabular-nums'] as const },
});

export const shape = {
  radiusCard: 20,
  radiusControl: 14,
  screenPad: 20,
  gap: 16,
  tapMin: 48,
  navHeight: 68,
  // Bottom padding for every scroll view so content clears the nav bar:
  // contentContainerStyle={{ paddingBottom: shape.navHeight + 32 + insets.bottom }}
} as const;

export const card = {
  backgroundColor: colors.surface,
  borderWidth: 1,
  borderColor: colors.border,
  borderRadius: shape.radiusCard,
  padding: 20,
  shadowColor: colors.ink,
  shadowOpacity: 0.06,
  shadowRadius: 3,
  shadowOffset: { width: 0, height: 1 },
  elevation: 1,
} as const;

export const option = (selected: boolean) => ({
  minHeight: shape.tapMin,
  paddingVertical: 12,
  paddingHorizontal: 14,
  borderRadius: shape.radiusControl,
  borderWidth: 2,
  borderColor: selected ? colors.cobalt : colors.border,
  backgroundColor: selected ? colors.selectedBg : colors.surface,
});

// Money in Spanish format: 1.284,56 €
export const formatEUR = (n: number) =>
  new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(n);

// Azulejo strip for hero cards (react-native-svg):
// <Svg width="100%" height={24}><Defs><Pattern id="tile" width={24} height={24} patternUnits="userSpaceOnUse">
//   <Rect width={24} height={24} fill={colors.cobalt} />
//   <Circle r={8.5} fill={colors.saffron} /><Circle cx={24} r={8.5} fill={colors.saffron} />
//   <Circle cy={24} r={8.5} fill={colors.saffron} /><Circle cx={24} cy={24} r={8.5} fill={colors.saffron} />
//   <Circle cx={12} cy={12} r={4} fill={colors.cal} />
// </Pattern></Defs><Rect width="100%" height={24} fill="url(#tile)" /></Svg>
