import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleProp, StyleSheet, Switch, Text, TextProps, View, ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { categoryById } from '../lib/categories';
import { Icon } from './Icon';
import { PAGE_MAX, useWide } from './layout';
import { tr } from '../i18n';
import { MAX_SCALE_BIG, Palette, cardShadow, fonts, radius, useTheme } from './theme';

/** Pressed look shared by every tappable surface: a touch dimmer and a touch smaller. */
export const pressedStyle = { opacity: 0.85, transform: [{ scale: 0.98 }] };

/** Space the floating tab bar takes at the bottom of every tab screen. */
export const TAB_BAR_SPACE = 110;

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const wide = useWide();
  // On a wide screen there's no floating tab bar, and the page is a centred column.
  const pad = wide
    ? { paddingTop: 32, paddingBottom: 48, paddingHorizontal: 32, width: '100%' as const, maxWidth: PAGE_MAX, alignSelf: 'center' as const }
    : { paddingTop: insets.top + 12, paddingBottom: insets.bottom + TAB_BAR_SPACE, paddingHorizontal: 16 };
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: c.page }, pad]}>{children}</View>;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.page }}
      contentContainerStyle={[pad, { gap: 12 }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

type Variant = 'title' | 'big' | 'h3' | 'body' | 'bold' | 'sub' | 'label' | 'amount';

export function T({ v = 'body', color, style, ...rest }: TextProps & { v?: Variant; color?: string }) {
  const { c } = useTheme();
  const base: Record<Variant, object> = {
    title: { fontFamily: fonts.display, fontSize: 28, letterSpacing: -0.7, color: c.ink },
    big: { fontFamily: fonts.number, fontSize: 38, letterSpacing: -1.4, color: c.ink },
    h3: { fontFamily: fonts.displayBold, fontSize: 17, letterSpacing: -0.2, color: c.ink },
    body: { fontFamily: fonts.body, fontSize: 15, color: c.ink },
    bold: { fontFamily: fonts.bodySemi, fontSize: 15, letterSpacing: -0.1, color: c.ink },
    sub: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: c.muted },
    label: { fontFamily: fonts.bodySemi, fontSize: 11.5, letterSpacing: 0.8, textTransform: 'uppercase', color: c.muted },
    amount: { fontFamily: fonts.bodySemi, fontSize: 15, letterSpacing: -0.2, color: c.ink, fontVariant: ['tabular-nums'] },
  };
  // Big display text stops growing at 130% so very large accessibility sizes can't push numbers off the card.
  const cap = v === 'big' || v === 'title' ? { maxFontSizeMultiplier: MAX_SCALE_BIG } : null;
  return <Text {...cap} {...rest} style={[base[v], color ? { color } : null, style]} />;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return <View style={[{ backgroundColor: c.card, borderRadius: radius.lg, padding: 16 }, cardShadow(c), style]}>{children}</View>;
}

/** Deep pine card with soft glows, for the number that matters. */
export function Hero({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const xml = `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><defs>
    <radialGradient id="a" cx="100%" cy="0%" r="90%"><stop offset="0" stop-color="${c.pine2}"/><stop offset="0.6" stop-color="${c.pine2}" stop-opacity="0"/></radialGradient>
    <radialGradient id="b" cx="0%" cy="100%" r="70%"><stop offset="0" stop-color="${c.accent}" stop-opacity="0.3"/><stop offset="0.6" stop-color="${c.accent}" stop-opacity="0"/></radialGradient>
    </defs><rect width="100" height="100" fill="${c.pine}"/><rect width="100" height="100" fill="url(#a)"/><rect width="100" height="100" fill="url(#b)"/></svg>`;
  return (
    <View style={[{ borderRadius: radius.xl, overflow: 'hidden', padding: 20 }, style]}>
      <View style={StyleSheet.absoluteFill}>
        <SvgXml xml={xml} width="100%" height="100%" />
      </View>
      {children}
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
        { backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 99, paddingVertical: 5, paddingHorizontal: 10 },
        pressed && pressedStyle,
      ]}
    >
      <T v="bold" color={c.onPine} style={{ fontSize: 12 }}>
        {children}
      </T>
    </Pressable>
  );
}

/** Segmented control: the selected option turns dark. */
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
    <View style={[{ flexDirection: 'row', backgroundColor: c.card, borderRadius: 16, padding: 4, gap: 4 }, cardShadow(c)]}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            style={({ pressed }) => [
              { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: 'center', backgroundColor: on ? c.ink : 'transparent' },
              pressed && !on && { opacity: 0.7 },
            ]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
          >
            <T v="bold" color={on ? c.card : c.muted} style={{ fontSize: 13 }}>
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
  const bg = on ? color ?? c.ink : c.card;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        { backgroundColor: bg, borderRadius: 99, paddingVertical: 8, paddingHorizontal: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: 'transparent' },
        !on && cardShadow(c),
        pressed && pressedStyle,
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      accessibilityLabel={label}
    >
      <T v="bold" color={on ? (color ? '#fff' : c.card) : muted ? c.muted : c.ink} style={{ fontSize: 13 }}>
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
}: {
  title: string;
  sub?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const { c } = useTheme();
  return (
    <View style={[styles.toggle, { backgroundColor: c.card }, cardShadow(c)]}>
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
    <View style={{ backgroundColor: bg ?? c.line, borderRadius: 99, paddingVertical: 2, paddingHorizontal: 7 }}>
      <T v="bold" color={color ?? c.muted} style={{ fontSize: 11 }}>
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
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 6, marginHorizontal: 2 }}>
      <T v="h3" style={{ fontSize: 17 }}>
        {title}
      </T>
      {action && (
        <Pressable onPress={onAction} accessibilityRole="button" hitSlop={10} style={({ pressed }) => pressed && { opacity: 0.6 }}>
          <T v="bold" color={c.accent} style={{ fontSize: 14 }}>
            {action}
          </T>
        </Pressable>
      )}
    </View>
  );
}

export function PrimaryButton({ label, onPress, ghost }: { label: string; onPress: () => void; ghost?: boolean }) {
  const { c } = useTheme();
  if (ghost)
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [{ padding: 12, alignItems: 'center' }, pressed && { opacity: 0.6 }]} accessibilityRole="button">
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
          backgroundColor: c.accent,
          borderRadius: radius.md,
          minHeight: 52,
          paddingHorizontal: 16,
          justifyContent: 'center',
          alignItems: 'center',
          shadowColor: c.accent,
          shadowOpacity: 0.25,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 4 },
          elevation: 3,
        },
        pressed && pressedStyle,
      ]}
      accessibilityRole="button"
    >
      <T v="bold" color="#fff" style={{ fontFamily: fonts.bodySemi, fontSize: 16, letterSpacing: 0 }}>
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
        { borderRadius: radius.md, minHeight: 50, justifyContent: 'center', alignItems: 'center', borderWidth: 1.5, borderColor: c.accent + '66', backgroundColor: c.accentSoft + '80' },
        pressed && pressedStyle,
      ]}
      accessibilityRole="button"
    >
      <T v="bold" color={c.accent}>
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
        { width: 40, height: 40, borderRadius: 14, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
        cardShadow(c),
        pressed && pressedStyle,
      ]}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Icon name={icon} color={c.ink} size={19} />
    </Pressable>
  );
}

export const softBox = (c: Palette, bg: string): ViewStyle => ({ backgroundColor: bg, borderRadius: 20, padding: 14 });

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', borderRadius: 14, paddingVertical: 11, paddingHorizontal: 12, gap: 12 },
});
