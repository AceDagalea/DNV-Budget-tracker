import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleProp, StyleSheet, Switch, Text, TextProps, TextStyle, View, ViewStyle } from 'react-native';
import Svg, { Circle, Defs, Pattern, Rect, SvgXml } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { categoryById } from '../lib/categories';
import { Icon } from './Icon';
import { PAGE_MAX, useWide } from './layout';
import { getLanguage, tr } from '../i18n';
import { colors as cuenta, shape } from './cuenta-theme';
import { MAX_SCALE_BIG, Palette, TAP_MIN, cardShadow, fonts, radius, useTheme } from './theme';

/** Pressed look shared by every tappable surface: a touch dimmer and a touch smaller. */
export const pressedStyle = { opacity: 0.85, transform: [{ scale: 0.98 }] };

/** Height of the floating bottom nav (cuenta-theme shape.navHeight). */
export const NAV_HEIGHT = shape.navHeight;
/** Bottom padding for every scrolling screen: nav height + 32, plus the phone's gesture bar (added in Screen). */
export const TAB_BAR_SPACE = NAV_HEIGHT + 32;

/**
 * Two columns on a computer, one column on a phone (left first). `narrowLeft` makes the left column the
 * smaller side panel. The columns wrap under each other when the window gets narrow.
 */
export function Columns({ left, right, narrowLeft }: { left: ReactNode; right: ReactNode; narrowLeft?: boolean }) {
  const wide = useWide();
  if (!wide)
    return (
      <>
        {left}
        {right}
      </>
    );
  const big = { flexGrow: 3, flexBasis: 460, gap: 20, minWidth: 0 };
  const small = { flexGrow: 2, flexBasis: 340, gap: 20, minWidth: 0 };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
      <View style={narrowLeft ? small : big}>{left}</View>
      <View style={narrowLeft ? big : small}>{right}</View>
    </View>
  );
}

/** Pressable style on the web when the mouse is over it (react-native-web adds `hovered`). */
export const isHovered = (st: object) => !!(st as { hovered?: boolean }).hovered;

/** A scrolling page. `max` widens the centred column on computers (the web Overview uses a wide grid). */
export function Screen({ children, scroll = true, max = PAGE_MAX }: { children: ReactNode; scroll?: boolean; max?: number }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const wide = useWide();
  // On a wide screen there's no floating tab bar, and the page is a centred column.
  const pad = wide
    ? { paddingTop: 40, paddingBottom: 64, paddingHorizontal: 40, width: '100%' as const, maxWidth: max, alignSelf: 'center' as const }
    : { paddingTop: insets.top + 12, paddingBottom: insets.bottom + TAB_BAR_SPACE, paddingHorizontal: shape.screenPad };
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: c.page }, pad]}>{children}</View>;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.page }}
      contentContainerStyle={[pad, { gap: wide ? 20 : 12 }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

type Variant = 'kicker' | 'title' | 'big' | 'h3' | 'body' | 'bold' | 'sub' | 'label' | 'amount';

/** No text in the app is smaller than this, before the Text size setting. */
const MIN_TEXT = 12;

/**
 * All app text. Sizes follow cuenta-theme.ts (makeType): body 16, secondary 15, labels 14,
 * and every size is multiplied by Settings > Text size.
 */
export function T({
  v = 'body',
  color,
  style,
  maxScale,
  fit,
  ...rest
}: TextProps & { v?: Variant; color?: string; maxScale?: number; fit?: boolean }) {
  const { c, scale: textScale } = useTheme();
  // fit: keep one line and shrink the text to the width available (big amounts, titles). Works the same
  // on phones and the web, where adjustsFontSizeToFit does nothing.
  const [width, setWidth] = useState(0);
  // maxScale: where space is fixed (the bottom nav), stop growing past this Text size.
  const scale = maxScale ? Math.min(textScale, maxScale) : textScale;
  const base: Record<Variant, TextStyle> = {
    kicker: { fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 20, color: c.accent },
    title: { fontFamily: fonts.display, fontSize: 40, lineHeight: 46, letterSpacing: -0.8, color: c.ink },
    big: { fontFamily: fonts.number, fontSize: 48, lineHeight: 54, letterSpacing: -1, color: c.ink, fontVariant: ['tabular-nums'] },
    h3: { fontFamily: fonts.display, fontSize: 22, lineHeight: 28, color: c.ink },
    body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: c.ink },
    bold: { fontFamily: fonts.bodySemi, fontSize: 16, lineHeight: 22, color: c.ink },
    sub: { fontFamily: fonts.body, fontSize: 15, lineHeight: 20, color: c.muted },
    label: { fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 20, color: c.muted },
    amount: { fontFamily: fonts.bodySemi, fontSize: 16, lineHeight: 22, color: c.ink, fontVariant: ['tabular-nums'] },
  };
  const flat = StyleSheet.flatten([base[v], color ? { color } : null, style]) as TextStyle;
  let size = Math.max(flat.fontSize ?? 16, MIN_TEXT) * scale;
  if (fit && width > 0 && typeof rest.children === 'string') {
    // Manrope/Instrument Sans average about 0.6 of the size per character in figures.
    const needed = rest.children.length * 0.6 * size;
    if (needed > width) size = Math.max(MIN_TEXT, (size * width) / needed);
  }
  // Keep the line height in step with the size, so bigger text never clips.
  const ratio = flat.lineHeight && flat.fontSize ? flat.lineHeight / flat.fontSize : undefined;
  const scaled: TextStyle = { ...flat, fontSize: size, lineHeight: ratio ? Math.max(ratio, 1.1) * size : undefined };
  // Big display text stops growing with the phone's own text setting at 130%, so numbers stay on the card.
  const cap = v === 'big' || v === 'title' ? { maxFontSizeMultiplier: MAX_SCALE_BIG } : null;
  if (fit)
    return (
      <View style={{ alignSelf: 'stretch' }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <Text {...cap} {...rest} numberOfLines={1} style={scaled} />
      </View>
    );
  return <Text {...cap} {...rest} style={scaled} />;
}

/**
 * Page title. In English, the Spanish name sits above it as a small Teja label (Impuestos, Presupuesto, Ajustes),
 * so people learn the words they'll see on official forms. In Spanish the title already is that word.
 */
export function PageTitle({ title, es, right }: { title: string; es: string; right?: ReactNode }) {
  const showKicker = getLanguage() === 'en';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginBottom: 4 }}>
      <View style={{ flex: 1 }} accessible accessibilityRole="header">
        {showKicker && (
          <T v="kicker">
            {es}
          </T>
        )}
        <T v="title" fit>
          {title}
        </T>
      </View>
      {right}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return <View style={[{ backgroundColor: c.card, borderRadius: radius.lg, padding: 20 }, cardShadow(c), style]}>{children}</View>;
}

/**
 * The azulejo tile strip from cuenta-theme: 24px tall, Azulejo tiles with saffron corners and a Cal centre.
 * Only ever at the top of a screen's main blue hero card (use <Hero strip>).
 */
export function TileStrip() {
  // Each strip needs its own pattern id: on the web, a screen pushed over another would otherwise
  // point at the first screen's (hidden) pattern and show no tiles.
  const id = `cuentaTile${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Svg width="100%" height={24} accessible={false}>
      <Defs>
        <Pattern id={id} width={24} height={24} patternUnits="userSpaceOnUse">
          <Rect width={24} height={24} fill={cuenta.cobalt} />
          <Circle r={8.5} fill={cuenta.saffron} />
          <Circle cx={24} r={8.5} fill={cuenta.saffron} />
          <Circle cy={24} r={8.5} fill={cuenta.saffron} />
          <Circle cx={24} cy={24} r={8.5} fill={cuenta.saffron} />
          <Circle cx={12} cy={12} r={4} fill={cuenta.cal} />
        </Pattern>
      </Defs>
      <Rect width="100%" height={24} fill={`url(#${id})`} />
    </Svg>
  );
}

/** Blue (Azulejo) hero card for the number that matters. `strip` adds the tile strip: main hero of a screen only. */
export function Hero({ children, style, strip }: { children: ReactNode; style?: StyleProp<ViewStyle>; strip?: boolean }) {
  const { c } = useTheme();
  const flat = (StyleSheet.flatten(style) ?? {}) as ViewStyle;
  // Box placement stays on the card; padding and layout go on the body, so the strip runs edge to edge.
  const outer: Record<string, unknown> = {};
  const body: Record<string, unknown> = { padding: 20, flexGrow: 1 };
  for (const [k, v] of Object.entries(flat)) {
    const onCard = /^(margin|width|minWidth|maxWidth|flex$|flexGrow|flexShrink|flexBasis|alignSelf|borderRadius|backgroundColor)/.test(k);
    (onCard ? outer : body)[k as never] = v as never;
  }
  if (strip && flat.paddingTop === undefined) body.paddingTop = 18;
  return (
    <View style={[{ borderRadius: radius.xl, overflow: 'hidden', backgroundColor: c.pine }, outer]}>
      {strip && <TileStrip />}
      <View style={body}>{children}</View>
    </View>
  );
}

export function PillLight({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        { backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 99, minHeight: onPress ? TAP_MIN : undefined, justifyContent: 'center', paddingVertical: 6, paddingHorizontal: 14 },
        pressed && pressedStyle,
      ]}
    >
      <T v="bold" color={c.onPine} style={{ fontSize: 14 }}>
        {children}
      </T>
    </Pressable>
  );
}

/**
 * A choice option (cuenta-theme `option`): at least 48px, 2px border.
 * Selected = 2px Azulejo border on a light blue background, so it never relies on colour alone.
 */
export const selectedBox = (c: Palette, on: boolean): ViewStyle => ({
  minHeight: TAP_MIN,
  paddingVertical: 12,
  paddingHorizontal: 14,
  borderRadius: radius.md,
  borderWidth: 2,
  borderColor: on ? c.selected : c.line,
  backgroundColor: on ? c.selectedBg : c.card,
});

/** Segmented control: one box per option; the selected one gets the blue border and background. */
export function Seg<K extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (k: K) => void;
}) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            style={({ pressed }) => [
              selectedBox(c, on),
              { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
              pressed && !on && { opacity: 0.7 },
            ]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
          >
            <T v="bold" color={c.ink} style={{ fontFamily: on ? fonts.bodyBold : fonts.bodySemi, fontSize: 15, textAlign: 'center' }}>
              {tr(o.label)}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Pill({
  label,
  on,
  onPress,
  color,
  muted,
}: {
  label: string;
  on?: boolean;
  onPress: () => void;
  color?: string;
  muted?: boolean;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        selectedBox(c, !!on),
        { borderRadius: 99, paddingVertical: 10, paddingHorizontal: 16, justifyContent: 'center' },
        on && color ? { borderColor: color } : null,
        pressed && pressedStyle,
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      accessibilityLabel={label}
    >
      <T v="bold" color={muted && !on ? c.muted : c.ink} style={{ fontFamily: on ? fonts.bodyBold : fonts.bodySemi, fontSize: 15 }}>
        {label}
      </T>
    </Pressable>
  );
}

export function ToggleRow({
  title,
  sub,
  value,
  onChange,
  card,
}: {
  title: string;
  sub?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  /** Standalone, as its own white card. Leave off inside a card. */
  card?: boolean;
}) {
  const { c } = useTheme();
  return (
    <View style={[styles.toggle, card && [{ backgroundColor: c.card, paddingHorizontal: 16 }, cardShadow(c)]]}>
      <View style={{ flex: 1 }}>
        <T v="bold">{title}</T>
        {sub && <T v="sub">{sub}</T>}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={title}
        trackColor={{ true: c.save, false: c.line }}
        thumbColor="#fff"
      />
    </View>
  );
}

export function Avatar({ name, color, size = 28 }: { name: string; color: string; size?: number }) {
  const { c } = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 3,
        borderColor: c.card,
      }}
    >
      <T v="bold" color="#fff" style={{ fontSize: size * 0.42, fontFamily: fonts.bodyHeavy }}>
        {name.slice(0, 1).toUpperCase()}
      </T>
    </View>
  );
}

export function CategoryIcon({ id, size = 38 }: { id?: string; size?: number }) {
  const cat = categoryById(id);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 14,
        backgroundColor: cat.color + '1F',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={cat.icon} color={cat.color} size={size * 0.5} />
    </View>
  );
}

export function Chip({ label, color, bg }: { label: string; color?: string; bg?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ backgroundColor: bg ?? c.divider, borderRadius: 99, paddingVertical: 3, paddingHorizontal: 9 }}>
      <T v="bold" color={color ?? c.muted} style={{ fontSize: 14 }}>
        {label}
      </T>
    </View>
  );
}

/** Donut ring with segments [value, colour]. */
export function Ring({ parts, size, track }: { parts: [number, string][]; size: number; track: string }) {
  const r = 40;
  const C = 2 * Math.PI * r;
  const tot = parts.reduce((a, [v]) => a + Math.max(v, 0), 0) || 1;
  let off = 0;
  const segs = parts
    .map(([v, col]) => {
      const len = (Math.max(v, 0) / tot) * C;
      const seg =
        len > 0
          ? `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${col}" stroke-width="12" stroke-dasharray="${Math.max(len - 3, 0.01)} ${C}" stroke-dashoffset="${-off}" stroke-linecap="round" transform="rotate(-90 50 50)"/>`
          : '';
      off += len;
      return seg;
    })
    .join('');
  const xml = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="${r}" fill="none" stroke="${track}" stroke-width="12"/>${segs}</svg>`;
  return <SvgXml xml={xml} width={size} height={size} />;
}

export function SectionHead({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, marginHorizontal: 2 }}>
      <T v="h3" style={{ flexShrink: 1 }}>
        {title}
      </T>
      {action && (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          style={({ pressed }) => [{ minHeight: TAP_MIN, justifyContent: 'center', paddingLeft: 12 }, pressed && { opacity: 0.6 }]}
        >
          <T v="bold" color={c.accent} style={{ fontSize: 15 }}>
            {action}
          </T>
        </Pressable>
      )}
    </View>
  );
}

/** Tinta button. `accent` makes it the saffron key call to action (use once per screen at most). */
export function PrimaryButton({ label, onPress, ghost, accent }: { label: string; onPress: () => void; ghost?: boolean; accent?: boolean }) {
  const { c } = useTheme();
  if (ghost)
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [{ minHeight: TAP_MIN, padding: 12, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.6 }]} accessibilityRole="button">
        <T v="bold" color={c.muted}>
          {label}
        </T>
      </Pressable>
    );
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        {
          backgroundColor: accent ? c.cta : c.primary,
          borderRadius: radius.md,
          minHeight: 52,
          paddingHorizontal: 20,
          justifyContent: 'center',
          alignItems: 'center',
        },
        pressed && pressedStyle,
      ]}
      accessibilityRole="button"
    >
      <T v="bold" color={accent ? c.onCta : '#fff'} style={{ fontFamily: accent ? fonts.bodyBold : fonts.bodySemi }}>
        {label}
      </T>
    </Pressable>
  );
}

export function OutlineButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        { borderRadius: radius.md, minHeight: 52, paddingHorizontal: 20, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: c.line, backgroundColor: c.card },
        pressed && pressedStyle,
      ]}
      accessibilityRole="button"
    >
      <T v="bold" color={c.ink}>
        {label}
      </T>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label }: { icon: string; onPress: () => void; label: string }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        { width: TAP_MIN, height: TAP_MIN, borderRadius: radius.md, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
        cardShadow(c),
        pressed && pressedStyle,
      ]}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Icon name={icon} color={c.ink} size={21} />
    </Pressable>
  );
}

/** 48px close button for sheets and dialogs. */
export function CloseButton({ onPress }: { onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [{ width: TAP_MIN, height: TAP_MIN, borderRadius: 99, alignItems: 'center', justifyContent: 'center', backgroundColor: c.card }, cardShadow(c), pressed && pressedStyle]}
      accessibilityRole="button"
      accessibilityLabel={tr('Close')}
    >
      <Icon name="close" color={c.ink} size={22} />
    </Pressable>
  );
}

/** Dimmed backdrop behind bottom sheets (Tinta at 45%). */
export const SHEET_BACKDROP = 'rgba(27,31,59,0.45)';

/**
 * A note or call-out box. Cuenta cards are always white with the 1px border, so the tint argument is kept
 * only for older call sites; meaning comes from the words and icons inside.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const softBox = (c: Palette, _bg?: string): ViewStyle => ({ ...cardShadow(c), backgroundColor: c.card, borderRadius: radius.lg, padding: 16 });

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.lg, minHeight: 56, paddingVertical: 12, gap: 12 },
});
