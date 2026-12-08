import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { tr } from '../../i18n';
import { formatEuro } from '../../lib/money';
import type { Quarter } from '../../lib/tax/modelo130';
import { BOX_LABEL_303, computeModelo303 } from '../../lib/tax/modelo303';
import { defaultPeriod } from '../../lib/tax/tracker';
import { quarterExpenses } from '../../lib/reports/quarterPack';
import { useBudget } from '../../state/BudgetContext';
import { AmountField, Field } from '../../ui/fields';
import { Card, Hero, OutlineButton, T, softBox } from '../../ui/kit';
import { Line } from '../../ui/rows';
import { TAP_MIN, fonts, taxText, useTheme } from '../../ui/theme';
import { QuarterPicker } from './QuarterPicker';

export function Modelo303View() {
  const { c } = useTheme();
  const { data, tax, setTax } = useBudget();
  const initial = defaultPeriod(new Date());
  const [quarter, setQuarter] = useState<Quarter>(initial.quarter);
  const [showBoxes, setShowBoxes] = useState(false);
  const year = initial.year;
  const regime = tax.ivaRegime ?? 'general';

  if (regime !== 'general')
    return (
      <View style={[softBox(c, c.accentSoft), { gap: 6 }]}>
        <T v="bold">
          {regime === 'exempt'
            ? tr('No Modelo 303 for exempt activities')
            : regime === 'igicIpsi'
              ? tr('IGIC and IPSI aren’t covered')
              : tr('Recargo de equivalencia isn’t covered')}
        </T>
        <T v="sub">
          {regime === 'exempt'
            ? tr('With only IVA-exempt work (art. 20) you don’t file Modelo 303, and IVA on your costs is part of the expense for Modelo 130.')
            : regime === 'igicIpsi'
              ? tr('In Canarias you file IGIC (Modelo 420) with the Canary Islands tax agency, and in Ceuta or Melilla IPSI with the city, not Modelo 303. The app doesn’t work these out.')
              : tr('Retailers under recargo de equivalencia don’t file Modelo 303 for that activity: suppliers charge the recargo instead. Change the IVA setting on the Income tax tab if this is wrong.')}
        </T>
      </View>
    );

  const r = computeModelo303(data, year, quarter, tax.ivaCarryIn ?? 0);
  const missingRate = quarterExpenses(data, year, quarter).filter((e) => e.item.ivaRate === undefined).length;

  return (
    <>
      <Hero strip>
        <T v="label" color={c.onPineMuted}>
          {tr('IVA Q{q} {year} · estimate', { q: quarter, year })}
        </T>
        <T v="big" color="#fff" fit>
          {formatEuro(r.result >= 0 ? r.toPay : -r.toOffsetOrRefund)}
        </T>
        <T v="sub" color={c.onPineMuted}>
          {r.result > 0
            ? tr('to pay')
            : r.result < 0
              ? quarter === 4
                ? tr('in your favour: claim it back or carry it to next year')
                : tr('in your favour: offset against the next quarter')
              : tr('nothing to pay')}
        </T>
        <View style={{ marginTop: 14 }}>
          <QuarterPicker value={quarter} onChange={setQuarter} />
        </View>
      </Hero>

      <Card style={{ gap: 4 }}>
        <T v="h3" style={{ marginBottom: 4 }}>
          {tr('How it’s worked out')}
        </T>
        <Line label={tr('IVA you charged ({n} invoices)', { n: r.invoiceCount })} value={formatEuro(r.devengado)} />
        <Line label={tr('IVA on business costs ({n} expenses)', { n: r.expenseCount })} value={formatEuro(-r.deducible)} />
        {r.offsetUsed > 0 && <Line label={tr('Offset from earlier quarters')} value={formatEuro(-r.offsetUsed)} />}
        <Line label={tr('Result (box 71)')} value={formatEuro(r.result)} bold color={taxText(c)} />
        {r.offsetLeft > 0 && (
          <T v="sub" color={c.save}>
            {tr('{x} left to offset in later quarters.', { x: formatEuro(r.offsetLeft) })}
          </T>
        )}
        <Pressable
          onPress={() => setShowBoxes(!showBoxes)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showBoxes }}
          style={({ pressed }) => [{ minHeight: TAP_MIN, justifyContent: 'center' }, pressed && { opacity: 0.6 }]}
        >
          <T v="bold" color={c.accent} >
            {showBoxes ? tr('Hide the form, box by box') : tr('Show the form, box by box')}
          </T>
        </Pressable>
        {showBoxes &&
          BOX_LABEL_303.filter(([k]) => r.boxes[k]).map(([k, label]) => (
            <View key={k} style={{ flexDirection: 'row', gap: 8 }}>
              <T v="sub" style={{ width: 30, fontVariant: ['tabular-nums'] }}>
                {k}
              </T>
              <T style={{ flex: 1 }}>{tr(label)}</T>
              <T v="amount" >
                {formatEuro(r.boxes[k])}
              </T>
            </View>
          ))}
      </Card>

      {missingRate > 0 && (
        <View style={softBox(c, c.taxSoft)}>
          <T v="bold">{tr('{n} business expenses have no IVA rate', { n: missingRate })}</T>
          <T v="sub">{tr('Their IVA isn’t deducted. Open them on the Budget tab and pick the IVA rate on the receipt (21%, 10%, 4%, or 0% for things like insurance and the cuota).')}</T>
        </View>
      )}
      {r.invoiceCount === 0 && (
        <View style={[softBox(c, c.accentSoft), { gap: 8 }]}>
          <T v="sub">{tr('IVA you charge comes from your invoices. Log the invoices you sent this quarter to see the real figure.')}</T>
          <OutlineButton label={tr('Go to invoices')} onPress={() => router.push('/invoices')} />
        </View>
      )}

      <Card style={{ gap: 10 }}>
        <Field label={tr('IVA carried from last year')} help={tr('Box 87 of your last 303 of last year, if it was in your favour and you chose to offset it.')}>
          <AmountField label={tr('IVA carried from last year')} value={tax.ivaCarryIn ?? 0} onChange={(v) => setTax({ ivaCarryIn: v ?? 0 })} />
        </Field>
      </Card>

      <T v="sub" style={{ textAlign: 'center', fontFamily: fonts.body }}>
        {tr('Estimate based on the AEAT Modelo 303 instructions for 2026. Not covered: purchases from other EU countries or imports, investment goods, prorrata, monthly filing. Check with your gestor before filing.')}
      </T>
    </>
  );
}
