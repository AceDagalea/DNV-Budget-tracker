import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { tr } from '../i18n';
import { formatEuro } from '../lib/money';
import { BASIS_LABEL, PriceIndex, Product, Suggestion, answerLink, priceIndex } from '../lib/prices';
import { hasFeature } from '../lib/premium';
import { useBudget } from '../state/BudgetContext';
import { Chip, OutlineButton, T, pressedStyle } from '../ui/kit';
import { cardShadow, radius, useTheme } from '../ui/theme';

/** How many products free users can see. */
export const FREE_PRODUCTS = 3;

/** The price index for this household, and whether the full comparison is unlocked. */
export function usePrices(): { index: PriceIndex; pro: boolean } {
  const { data, prefs } = useBudget();
  const index = useMemo(() => priceIndex(data), [data]);
  return { index, pro: hasFeature(prefs, 'priceCompare') };
}

/** A unit price for showing: "0,89 €", with "per litre" etc. said separately. */
export const unitPrice = (cents: number) => formatEuro(Math.round(cents));

export const basisLabel = (p: Product) => tr(BASIS_LABEL[p.basis]);

/** Ask whether two names from different shops are the same product. */
export function SameProductCard({ s, left }: { s: Suggestion; left: number }) {
  const { c } = useTheme();
  const { replaceData } = useBudget();
  const answer = (same: boolean) => replaceData((d) => ({ ...d, priceLinks: answerLink(d.priceLinks ?? [], s.a, s.b, same) }));
  return (
    <View style={{ backgroundColor: c.selectedBg, borderRadius: radius.lg, padding: 16, gap: 8 }}>
      <T v="bold">{tr(left === 1 ? 'Same product? (1 to check)' : 'Same product? ({n} to check)', { n: left })}</T>
      <T v="body">{tr('“{a}” at {sa} and “{b}” at {sb}', { a: s.nameA, sa: s.shopA, b: s.nameB, sb: s.shopB })}</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <OutlineButton label={tr('Yes, same')} onPress={() => answer(true)} />
        </View>
        <View style={{ flex: 1 }}>
          <OutlineButton label={tr('No')} onPress={() => answer(false)} />
        </View>
      </View>
    </View>
  );
}

/** One product in the list: name, shops and basis on the left, the cheapest price and shop on the right. */
export function ProductRow({ p, first }: { p: Product; first?: boolean }) {
  const { c } = useTheme();
  const best = p.shops[0];
  const basis = basisLabel(p);
  const sub = [tr('{n} shops', { n: p.shops.length }), basis].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/price', params: { id: p.id } })}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          minHeight: 64,
          paddingVertical: 12,
          borderTopWidth: first ? 0 : 1,
          borderTopColor: c.divider,
        },
        pressed && pressedStyle,
      ]}
      accessibilityRole="button"
      accessibilityLabel={tr('{name}: cheapest at {shop}, {x} {basis}', { name: p.label, shop: best.shop, x: unitPrice(best.unit), basis })}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <T v="bold" numberOfLines={2}>
          {p.label}
        </T>
        <T v="sub">{sub}</T>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <T v="amount">{unitPrice(best.unit)}</T>
        <Chip label={best.shop} color={c.save} bg={c.saveSoft} />
      </View>
    </Pressable>
  );
}

/** What Pro adds, where free users would see more. There is no paywall yet, so this only explains. */
export function ProCard({ text }: { text: string }) {
  const { c } = useTheme();
  return (
    <View style={[{ backgroundColor: c.card, borderRadius: radius.lg, padding: 16, gap: 6 }, cardShadow(c)]}>
      <View style={{ flexDirection: 'row' }}>
        <Chip label="Pro" color={c.selected} bg={c.selectedBg} />
      </View>
      <T v="bold">{text}</T>
      <T v="sub">{tr('Price comparison is part of Cuenta Pro.')}</T>
    </View>
  );
}
