import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { BudgetBar } from '../features/BudgetBar';
import { FREE_PRODUCTS, ProCard, ProductRow, SameProductCard, usePrices } from '../features/prices';
import { tr } from '../i18n';
import { formatEuro } from '../lib/money';
import { Card, Chip, Hero, IconButton, Screen, Seg, T } from '../ui/kit';
import { useTheme } from '../ui/theme';

type Tab = 'products' | 'shops';

/** Which shop is cheaper, built from scanned receipts: per product, and per shop. */
export default function Prices() {
  const { c } = useTheme();
  const { index, pro } = usePrices();
  const [tab, setTab] = useState<Tab>('products');
  const shown = pro ? index.compared : index.compared.slice(0, FREE_PRODUCTS);
  const hidden = index.compared.length - shown.length;
  const next = index.suggestions[0];

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconButton icon="chevronLeft" label={tr('Back')} onPress={() => router.back()} />
        <T v="title" style={{ flex: 1 }}>
          {tr('Prices')}
        </T>
      </View>

      {index.compared.length === 0 ? (
        <>
          <Card style={{ gap: 8 }}>
            <T v="h3">{tr('Prices build up from your receipts')}</T>
            <T v="body">
              {tr(
                'Scan receipts from at least two shops. When you buy the same product in both, it shows here with the cheapest shop. A few weeks of receipts is usually enough.',
              )}
            </T>
            <T v="sub">{tr('{n} products read so far', { n: index.all.length })}</T>
          </Card>
          {next && <SameProductCard s={next} left={index.suggestions.length} />}
        </>
      ) : (
        <>
          <Seg
            options={[
              { key: 'products', label: tr('Products') },
              { key: 'shops', label: tr('Shops') },
            ]}
            value={tab}
            onChange={setTab}
          />
          {tab === 'products' ? (
            <>
              {pro && (
                <Hero>
                  <T v="label" color={c.onPineMuted}>
                    {tr('Buying each at its cheapest shop')}
                  </T>
                  <T v="big" color="#fff" fit>
                    {index.monthlySaving > 0 ? tr('−{x} a month', { x: formatEuro(index.monthlySaving) }) : tr('You already buy well')}
                  </T>
                  <T v="sub" color={c.onPineMuted}>
                    {tr(
                      index.compared.length === 1
                        ? 'From 1 product you buy in 2 or more shops'
                        : 'From {n} products you buy in 2 or more shops',
                      {
                        n: index.compared.length,
                      },
                    )}
                  </T>
                </Hero>
              )}
              <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
                {shown.map((p, i) => (
                  <ProductRow key={p.id} p={p} first={i === 0} />
                ))}
              </Card>
              {hidden > 0 && <ProCard text={tr('See all {n} products and what you could save each month', { n: index.compared.length })} />}
              {next && <SameProductCard s={next} left={index.suggestions.length} />}
            </>
          ) : pro ? (
            <>
              <T v="sub">{tr('For products you’ve bought in more than one shop: how far each shop is above the cheapest, on average.')}</T>
              <Card style={{ gap: 16 }}>
                {index.shops.map((s, i) => (
                  <View key={s.shop} style={{ gap: 6 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <T v="bold">{s.shop}</T>
                      <T v="bold" color={i === 0 ? c.save : c.ink}>
                        {s.above < 0.005 ? tr('Cheapest') : tr('+{p}%', { p: Math.round(s.above * 100) })}
                      </T>
                    </View>
                    <BudgetBar spent={1 + s.above} budget={1 + (index.shops[index.shops.length - 1]?.above ?? 0)} />
                    <T v="sub">{tr('Cheapest for {a} of {b} products', { a: s.cheapestFor.length, b: s.products })}</T>
                  </View>
                ))}
              </Card>
              <Card style={{ gap: 6 }}>
                <T v="h3">{tr('Where to buy what')}</T>
                {index.shops
                  .filter((s) => s.cheapestFor.length)
                  .map((s) => (
                    <T key={s.shop} v="body">
                      <T v="bold">{s.shop}: </T>
                      {s.cheapestFor.slice(0, 5).join(', ').toLowerCase()}
                      {s.cheapestFor.length > 5 ? tr(' and {n} more', { n: s.cheapestFor.length - 5 }) : ''}
                    </T>
                  ))}
              </Card>
            </>
          ) : (
            <ProCard text={tr('See which shop is cheapest for everything you buy, and where to buy what.')} />
          )}
          <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
            <Chip label={tr('From your own receipts')} />
          </View>
          <T v="sub" style={{ textAlign: 'center' }}>
            {tr('Prices show what you paid, not today’s shelf price.')}
          </T>
        </>
      )}
    </Screen>
  );
}
