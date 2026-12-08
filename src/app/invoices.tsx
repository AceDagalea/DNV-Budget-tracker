import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { tr } from '../i18n';
import { invoiceTotals } from '../lib/invoices/calc';
import { issuingAvailable } from '../lib/invoices/issuing';
import type { Invoice } from '../lib/invoices/types';
import { formatEuro } from '../lib/money';
import { esDate } from '../lib/reports/format';
import { quarterOf } from '../lib/tax/tracker';
import { useBudget } from '../state/BudgetContext';
import { Card, Chip, Hero, OutlineButton, PrimaryButton, Screen, Seg, T } from '../ui/kit';
import { PageHeader } from '../ui/rows';
import { taxText, useTheme } from '../ui/theme';

type Filter = 'all' | 'unpaid' | 'drafts';

export default function Invoices() {
  const { c } = useTheme();
  const { data, prefs } = useBudget();
  const [filter, setFilter] = useState<Filter>('all');
  const canIssue = issuingAvailable(prefs);
  const all = [...(data.invoices ?? [])].sort((a, b) => b.issueDate.localeCompare(a.issueDate) || (b.fullNumber ?? '').localeCompare(a.fullNumber ?? ''));
  const shown = all.filter((i) =>
    filter === 'drafts' ? i.status === 'draft' : filter === 'unpaid' ? i.status === 'issued' && !i.paidDate : true,
  );

  const now = new Date();
  const year = now.getFullYear();
  const q = quarterOf(`${year}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  const inQuarter = all.filter((i) => i.status === 'issued' && i.issueDate.startsWith(String(year)) && quarterOf(i.issueDate.slice(0, 7)) === q);
  const totals = inQuarter.reduce(
    (t, i) => {
      const x = invoiceTotals(i);
      return { base: t.base + x.base, iva: t.iva + x.iva, ret: t.ret + x.retencion };
    },
    { base: 0, iva: 0, ret: 0 },
  );
  const unpaid = all.filter((i) => i.status === 'issued' && !i.paidDate);
  const unpaidSum = unpaid.reduce((t, i) => t + invoiceTotals(i).toPay, 0);
  const overdue = unpaid.filter((i) => i.dueDate && i.dueDate < now.toISOString().slice(0, 10)).length;

  return (
    <Screen>
      <PageHeader title={tr('Invoices')} />
      <Hero>
        <T v="label" color={c.onPineMuted}>
          {tr('Invoiced in Q{q} {year}', { q, year })}
        </T>
        <T v="big" color="#fff" adjustsFontSizeToFit numberOfLines={1}>
          {formatEuro(totals.base)}
        </T>
        <T v="sub" color={c.onPineMuted}>
          {tr('IVA charged {iva} · retención {ret}', { iva: formatEuro(totals.iva), ret: formatEuro(totals.ret) })}
        </T>
        {unpaid.length > 0 && (
          <T v="bold" color="#fff" style={{ marginTop: 10 }}>
            {tr('{n} unpaid · {sum}', { n: unpaid.length, sum: formatEuro(unpaidSum) })}
            {overdue ? ` · ${tr('{n} overdue', { n: overdue })}` : ''}
          </T>
        )}
      </Hero>

      {canIssue && <PrimaryButton label={tr('+ New invoice')} onPress={() => router.push({ pathname: '/invoice', params: { mode: 'new' } })} />}
      <OutlineButton label={tr('+ Log an invoice made elsewhere')} onPress={() => router.push({ pathname: '/invoice', params: { mode: 'log' } })} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <OutlineButton label={tr('Clients')} onPress={() => router.push('/clients')} />
        </View>
        <View style={{ flex: 1 }}>
          <OutlineButton label={tr('Business details')} onPress={() => router.push('/business')} />
        </View>
      </View>

      <Seg<Filter>
        options={[
          { key: 'all', label: tr('All') },
          { key: 'unpaid', label: tr('Unpaid') },
          ...(canIssue ? [{ key: 'drafts' as Filter, label: tr('Drafts') }] : []),
        ]}
        value={filter}
        onChange={setFilter}
      />
      <Card style={{ paddingVertical: 4, paddingHorizontal: 14 }}>
        {shown.length === 0 && (
          <T v="sub" style={{ paddingVertical: 14 }}>
            {filter === 'all' ? tr('No invoices yet. Log the ones you send, and Modelo 130 and 303 fill themselves in.') : tr('Nothing here.')}
          </T>
        )}
        {shown.map((i, n) => (
          <InvoiceRow key={i.id} inv={i} first={n === 0} />
        ))}
      </Card>
    </Screen>
  );
}

function InvoiceRow({ inv, first }: { inv: Invoice; first: boolean }) {
  const { c } = useTheme();
  const t = invoiceTotals(inv);
  const overdue = inv.status === 'issued' && !inv.paidDate && inv.dueDate && inv.dueDate < new Date().toISOString().slice(0, 10);
  const chip =
    inv.status === 'draft' ? (
      <Chip label={tr('Draft')} />
    ) : inv.status === 'cancelled' ? (
      <Chip label={tr('Voided')} color={c.danger} bg={c.danger + '22'} />
    ) : inv.paidDate ? (
      <Chip label={tr('Paid')} color={c.save} bg={c.saveSoft} />
    ) : (
      <Chip label={overdue ? tr('Overdue') : tr('Unpaid')} color={overdue ? c.danger : taxText(c)} bg={overdue ? c.danger + '22' : c.taxSoft} />
    );
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/invoice', params: { id: inv.id } })}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: c.line }, pressed && { opacity: 0.7 }]}
      accessibilityRole="button"
    >
      <View style={{ flex: 1, gap: 3 }}>
        <T v="bold" numberOfLines={1}>
          {inv.client.name || tr('No client')}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T v="sub">
            {inv.fullNumber ?? tr('Draft')} · {esDate(inv.issueDate)}
          </T>
          {chip}
        </View>
      </View>
      <T v="amount" style={{ textDecorationLine: inv.status === 'cancelled' ? 'line-through' : 'none' }}>
        {formatEuro(t.total)}
      </T>
    </Pressable>
  );
}
