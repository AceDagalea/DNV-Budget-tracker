import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { T } from './kit';

/**
 * The Cuenta "Euro C" logo, drawn from assets/brand/cuenta-logo.svg and cuenta-logo-mark-only.svg
 * (same paths, same colours). Never recolour, stretch, rotate or add effects.
 *
 * - variant "full": saffron C and white bar on the Tinta rounded square. App icon style.
 * - variant "mark": no square, Tinta bar. Next to the wordmark on light backgrounds.
 * - onDark: for "full" on a dark background (e.g. the Tinta sidebar), a subtle 2px #3A3F63 outline
 *   so the square doesn't disappear.
 */
export function Logo({ size = 32, variant = 'full', onDark }: { size?: number; variant?: 'full' | 'mark'; onDark?: boolean }) {
  const full = variant === 'full';
  // 2px outline at this size, in the logo's 100-unit drawing.
  const outline = (2 / size) * 100;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
      {full && <Rect width={100} height={100} rx={24} fill="#1B1F3B" />}
      {full && onDark && (
        <Rect x={outline / 2} y={outline / 2} width={100 - outline} height={100 - outline} rx={24 - outline / 2} fill="none" stroke="#3A3F63" strokeWidth={outline} />
      )}
      <Path d="M70 30 A28 28 0 1 0 70 70" fill="none" stroke="#F2B233" strokeWidth={13} strokeLinecap="round" />
      <Path d="M30 50 H60" stroke={full ? '#FFFFFF' : '#1B1F3B'} strokeWidth={10} strokeLinecap="round" />
    </Svg>
  );
}

/** Manrope's capital height, as a share of the font size. */
const CAP_HEIGHT = 0.72;

/**
 * Logo + "cuenta" wordmark. The logo is about 1.2× the wordmark's cap height, with a gap of a quarter
 * of the logo's width. Light backgrounds: mark-only logo, Tinta wordmark. Dark: full logo with outline, white wordmark.
 * `size` is the wordmark's font size.
 */
export function Lockup({ size = 24, onDark }: { size?: number; onDark?: boolean }) {
  const logo = Math.round(size * CAP_HEIGHT * 1.2);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: logo / 4 }} accessible accessibilityRole="header" accessibilityLabel="Cuenta">
      <Logo size={logo} variant={onDark ? 'full' : 'mark'} onDark={onDark} />
      <T
        maxScale={1}
        style={{ fontFamily: 'Manrope_800ExtraBold', fontSize: size, lineHeight: size * 1.2, letterSpacing: -0.04 * size, color: onDark ? '#FFFFFF' : '#1B1F3B' }}
      >
        cuenta
      </T>
    </View>
  );
}
