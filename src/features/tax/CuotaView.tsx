import { View } from 'react-native';

import { tr } from '../../i18n';
import { LineItem, monthKey } from '../../lib/budget';
import { formatEuro } from '../../lib/money';
import { TRAMOS_2026, checkCuota, cuotaFor } from '../../lib/tax/cuota';
import { invoiceIncome, irpfExpense } from '../../lib/tax/iva';
import { useBudget } from '../../state/BudgetContext';
import { Card, Hero, T, ToggleRow, softBox } from '../../ui/kit';
import { Line } from '../../ui/rows';
import { taxText, useTheme } from '../../ui/theme';

const isCuota = (i: LineItem) => /aut[oó]nomo|\breta\b|cuota de aut|seguridad social/i.test(i.name);

/** Which RETA bracket this year's income points to, and whether the cuota being paid fits it. */
export function CuotaView() {
  const { c } = useTheme();
  const { data, tax, setTax, currentMonth } = useBudget();
  const year = Number(currentMonth.slice(0, 4));
  const regime = tax.ivaRegime ?? 'general';

  let income = 0;
  let expenses = 0;
  let cuotaPaid: number | undefined;
  let months = 0;
  for (let m = 1; m <= 12; m++) {
    const key = `${year}-${String(m).padStart(2, '0')}`;
    if (key > currentMonth) break;
    const rec = data.months[key];
    if (!rec && tax.incomeFrom !== 'invoices') continue;
    months++;
    if (!rec) continue;
    if (tax.incomeFrom !== 'invoices') income += rec.incomes.filter((i) => i.name === tax.autonomoIncome).reduce((t, i) => t + i.amount, 0);
    for (const e of [...rec.expenses, ...rec.oneOffs]) {
      if (isCuota(e)) {
        if (key === currentMonth || cuotaPaid === undefined) cuotaPaid = e.amount;
        continue;
      }
      expenses += irpfExpense(e, regime);
    }
  }
  if (tax.incomeFrom === 'invoices') income = invoiceIncome(data, `${year}-01-01`, `${monthKey(new Date())}-31`).base;

  if (year !== 2026)
    return (
      <View style={softBox(c, c.accentSoft)}>
        <T v="bold">{tr('{year} brackets aren’t in the app yet', { year })}</T>
        <T v="sub">{tr('The cuota check only has the 2026 brackets and rates.')}</T>
      </View>
    );

  if (months === 0 || income === 0)
    return (
      <View style={softBox(c, c.accentSoft)}>
        <T v="bold">{tr('Add some income first')}</T>
        <T v="sub">{tr('The check projects your year from the months entered so far.')}</T>
      </View>
    );

  const r = checkCuota({ incomeYtd: income, expensesYtd: expenses, monthsCounted: months, simplified: tax.method === 'simplificada', cuotaPaid });
  const label = (t: (typeof TRAMOS_2026)[number]) => `${t.table === 'reducida' ? tr('Reduced') : tr('General')} ${t.n}`;
  const status =
    tax.reducedCuota
      ? { color: taxText(c), bg: c.taxSoft, title: tr('Reduced cuota: no comparison'), body: tr('With the tarifa plana, a pluriactividad bonus or another reduction, what you owe isn’t your bracket’s minimum, so the app doesn’t compare. The bracket above is for when the reduction ends.') }
      : r.regularizacion === undefined
      ? null
      : r.regularizacion > 0
        ? { color: c.danger, bg: c.danger + '1A', title: tr('You may owe about {x} at the year-end review', { x: formatEuro(r.regularizacion) }), body: tr('Your cuota is below the minimum for your income. Raising it now in Import@ss avoids a bill later.') }
        : r.regularizacion < 0
          ? { color: c.save, bg: c.saveSoft, title: tr('You may get about {x} back', { x: formatEuro(-r.regularizacion) }), body: tr('Your cuota is above the maximum for your income. You can lower it in Import@ss.') }
          : { color: c.save, bg: c.saveSoft, title: tr('Your cuota fits your income'), body: tr('It’s within your bracket’s range, so no big surprise is expected.') };

  return (
    <>
      <Hero strip>
        <T v="label" color={c.onPineMuted}>
          {tr('Your income bracket for {year}', { year })}
        </T>
        <T v="big" color="#fff">
          {label(r.tramo)}
        </T>
        <T v="sub" color={c.onPineMuted}>
          {tr('Net income about {x} a month · cuota {min} to {max}', { x: formatEuro(r.monthlyNet), min: formatEuro(r.cuotaMin), max: formatEuro(r.cuotaMax) })}
        </T>
      </Hero>
      {status && (
        <View style={softBox(c, status.bg)}>
          <T v="bold" color={status.color}>
            {status.title}
          </T>
          <T v="sub">{status.body}</T>
        </View>
      )}
      <ToggleRow
        card
        title={tr('I pay a reduced cuota')}
        sub={tr('Tarifa plana, pluriactividad or another bonus')}
        value={!!tax.reducedCuota}
        onChange={(v) => setTax({ reducedCuota: v })}
      />
      {cuotaPaid === undefined && !tax.reducedCuota && (
        <View style={softBox(c, c.taxSoft)}>
          <T v="sub">{tr('Add your cuota de autónomo as a monthly bill (named “Cuota de autónomo”) to compare it with your bracket.')}</T>
        </View>
      )}
      <Card style={{ gap: 4 }}>
        <T v="h3" style={{ marginBottom: 4 }}>
          {tr('How it’s worked out')}
        </T>
        <Line label={tr('Income, projected for the year')} value={formatEuro(r.projectedIncome)} />
        <Line label={tr('Expenses, without the cuota')} value={formatEuro(-r.projectedExpenses)} />
        <Line label={tr('Monthly net income counted')} value={formatEuro(r.monthlyNet)} bold color={taxText(c)} />
        {cuotaPaid !== undefined && <Line label={tr('Cuota you pay now')} value={formatEuro(cuotaPaid)} />}
        <T v="sub" style={{ marginTop: 6 }}>
          {tr('Projected from {n} months. The Seguridad Social adds your cuota back to your net income, takes off 7% for general expenses and divides by 12.', { n: months })}
        </T>
      </Card>
      <Card style={{ gap: 2 }}>
        <T v="label" style={{ marginBottom: 6 }}>
          {tr('2026 brackets (monthly net income → minimum cuota)')}
        </T>
        {TRAMOS_2026.map((t) => {
          const on = t === r.tramo;
          return (
            <View key={label(t)} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, paddingHorizontal: 8, borderRadius: 10, borderWidth: 2, borderColor: on ? c.selected : 'transparent', backgroundColor: on ? c.selectedBg : 'transparent' }}>
              <T v={on ? 'bold' : 'sub'} >
                {label(t)}: {t.to ? tr('up to {x}', { x: formatEuro(t.to) }) : tr('over {x}', { x: formatEuro(t.from - 1) })}
              </T>
              <T v={on ? 'bold' : 'sub'} >
                {formatEuro(cuotaFor(t.baseMin))}
              </T>
            </View>
          );
        })}
      </Card>
      <T v="sub" style={{ textAlign: 'center' }}>
        {tr('Brackets and bases from the 2026 cotización order (BOE-A-2026-7296), total rate 31.5%. Estimate only; flat-rate and other reductions aren’t included.')}
      </T>
    </>
  );
}
