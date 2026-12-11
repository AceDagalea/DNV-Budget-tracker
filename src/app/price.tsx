import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { FREE_PRODUCTS, ProCard, basisLabel, unitPrice, usePrices } from '../features/prices';
import { shortDay, tr } from '../i18n';
import { splitProduct } from '../lib/prices';
import { useBudget } from '../state/BudgetContext';
import { Card, Chip, Hero, IconButton, OutlineButton, Screen, T } from '../ui/kit';
import { useToast } from '../ui/Toast';
import { useTheme } from '../ui/theme';

/** One product: every shop's latest price, cheapest first, and what it cost over time. */
export default function Price() {
  const { c } = useTheme();
  const toast = useToast();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data, replaceData } = useBudget();
  const { index, pro } = usePrices();
  const p = index.all.find((x) => x.id === id);
  const allowed = pro || index.compared.slice(0, FREE_PRODUCTS).some((x) => x.id === id);

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <IconButton icon="chevronLeft" label={tr('Back')} onPress={() => router.back()} />
      <T v="title" style={{ flex: 1 }} numberOfLines={2}>
        {p?.label ?? tr('Prices')}
      </T>
    </View>
  );
  if (!p || !p.shops.length)
    return (
      <Screen>
        {header}
        <Card>
          <T v="body">{tr('This product isn’t in your receipts any more.')}</T>
        </Card>
      </Screen>
    );
  if (!allowed)
    return (
      <Screen>
        {header}
        <ProCard text={tr('See every shop’s price for {name}', { name: p.label })} />
      </Screen>
    );

  const best = p.shops[0];
  const basis = basisLabel(p);
  const base = p.shops.find((s) => s.count === Math.max(...p.shops.map((x) => x.count))) ?? best;
  const history = p.obs.filter((o) => o.shop === base.shop).slice(-6);
  const top = Math.max(...history.map((o) => o.unit));
  const low = Math.min(...history.map((o) => o.unit));
  const checks = p.obs.filter((o) => o.check);

  const split = () => {
    const before = data;
    replaceData((d) => ({ ...d, priceLinks: splitProduct(d.priceLinks ?? [], p) }));
    router.back();
    toast(tr('Split {name}', { name: p.label }), () => replaceData(before));
  };

  return (
    <Screen>
      {header}
      <Hero>
        <T v="label" color={c.onPineMuted}>
          {tr(p.shops.length > 1 ? 'Cheapest last time you bought it' : 'Only bought at one shop so far')}
        </T>
        <T v="big" color="#fff" fit>
          {tr('{x} at {shop}', { x: unitPrice(best.unit), shop: best.shop })}
        </T>
        {basis ? (
          <T v="sub" color={c.onPineMuted}>
            {basis}
          </T>
        ) : null}
      </Hero>

      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        {p.shops.map((s, i) => (
          <View
            key={s.shop}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              minHeight: 64,
              paddingVertical: 12,
              borderTopWidth: i ? 1 : 0,
              borderTopColor: c.divider,
            }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="bold">{s.shop}</T>
              <T v="sub" numberOfLines={1}>
                {s.latest.name} · {shortDay(s.date)}
              </T>
            </View>
            <T v="amount">{unitPrice(s.unit)}</T>
            {i === 0 && p.shops.length > 1 ? (
              <Chip label={tr('Cheapest')} color={c.save} bg={c.saveSoft} />
            ) : i > 0 ? (
              <T v="sub" style={{ minWidth: 52, textAlign: 'right' }}>
                +{unitPrice(s.unit - best.unit)}
              </T>
            ) : null}
          </View>
        ))}
      </Card>

      {history.length >= 2 && (
        <Card style={{ gap: 10 }}>
          <T v="h3">{tr('Price over time at {shop}', { shop: base.shop })}</T>
          <View
            style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 80 }}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {history.map((o, i) => (
              <View
                key={o.id}
                style={{
                  flex: 1,
                  height: `${top > low ? 30 + (70 * (o.unit - low)) / (top - low) : 70}%`,
                  borderRadius: 6,
                  backgroundColor: i === history.length - 1 ? c.selected : c.selectedBg,
                }}
              />
            ))}
          </View>
          <T v="sub">
            {tr('{a} on {d1} → {b} on {d2}', {
              a: unitPrice(history[0].unit),
              d1: shortDay(history[0].date),
              b: unitPrice(history[history.length - 1].unit),
              d2: shortDay(history[history.length - 1].date),
            })}
          </T>
        </Card>
      )}

      {checks.length > 0 && (
        <Card style={{ gap: 6, backgroundColor: c.taxSoft }}>
          <T v="bold">{tr(checks.length === 1 ? '1 price to check' : '{n} prices to check', { n: checks.length })}</T>
          <T v="sub">
            {tr('These are far from the usual price, so they may have been misread. They’re left out of the comparison until fixed.')}
          </T>
          {checks.map((o) => (
            <T key={o.id} v="body">
              {o.shop} · {shortDay(o.date)} · {unitPrice(o.unit)}
            </T>
          ))}
        </Card>
      )}

      {p.merged && <OutlineButton label={tr('Not the same product? Split it')} onPress={split} />}
    </Screen>
  );
}
