import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { treatmentHelp, treatmentLabel, typeLabel } from '../features/invoiceLabels';
import { getLanguage, tr } from '../i18n';
import { newId } from '../lib/budget';
import { invoiceTotals, suggestedRetencion, suggestedTreatment, treatmentNote } from '../lib/invoices/calc';
import { invoiceHtml } from '../lib/invoices/document';
import { cancelInvoice, draftRectification, issueInvoice, issuingAvailable } from '../lib/invoices/issuing';
import { defaultSeries } from '../lib/invoices/numbering';
import { IVA_RATES, Invoice, InvoiceLine, IvaRate, IvaTreatment, Party } from '../lib/invoices/types';
import { invoiceProblems, profileProblems } from '../lib/invoices/validate';
import { formatEuro } from '../lib/money';
import { sharePdf } from '../lib/share';
import { useBudget } from '../state/BudgetContext';
import { remove, upsert } from '../state/records';
import { AmountField, Choice, DateField, Field, TextField } from '../ui/fields';
import { Icon } from '../ui/Icon';
import { Card, Chip, OutlineButton, Pill, PrimaryButton, Screen, T, ToggleRow, softBox } from '../ui/kit';
import { Line, PageHeader } from '../ui/rows';
import { useToast } from '../ui/Toast';
import { fonts, taxText, useTheme } from '../ui/theme';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const TREATMENTS: IvaTreatment[] = ['standard', 'euServices', 'nonEuServices', 'exempt', 'reverseCharge', 'euGoods', 'exportGoods'];

/**
 * One invoice. ?mode=log records an invoice made elsewhere; ?mode=new drafts one to issue here
 * (development builds only); ?id= opens an existing one; ?rectify=<id> drafts a correction.
 */
export default function InvoiceScreen() {
  const { c } = useTheme();
  const toast = useToast();
  const params = useLocalSearchParams<{ id?: string; mode?: 'log' | 'new'; rectify?: string }>();
  const { data, replaceData, prefs } = useBudget();
  const all = data.invoices ?? [];
  const profile = data.business;
  const canIssue = issuingAvailable(prefs);

  const initial = useMemo<Invoice>(() => {
    const found = all.find((i) => i.id === params.id);
    if (found) return found;
    const orig = params.rectify ? all.find((i) => i.id === params.rectify) : undefined;
    if (orig) return draftRectification(orig, { invoice: newId(), line: newId }, today());
    const day = today();
    const origin = params.mode === 'new' && canIssue ? 'issued' : 'logged';
    const now = new Date().toISOString();
    return {
      id: newId(),
      origin,
      status: origin === 'issued' ? 'draft' : 'issued',
      type: 'F1',
      series: defaultSeries(Number(day.slice(0, 4))),
      issueDate: day,
      dueDate: profile?.paymentDays ? addDays(day, profile.paymentDays) : undefined,
      client: { name: '', taxId: '', country: 'ES', isBusiness: true },
      lines: [{ id: newId(), description: '', quantity: 1, unitPrice: 0, ivaRate: profile?.defaultIvaRate ?? 21 }],
      treatment: 'standard',
      retencionPct: 0,
      createdAt: now,
      updatedAt: now,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [inv, setInv] = useState<Invoice>(initial);
  const [saveClient, setSaveClient] = useState(!initial.clientId);
  const [confirm, setConfirm] = useState<'issue' | 'void' | 'delete' | null>(null);
  const isNew = !all.some((i) => i.id === inv.id);
  const locked = inv.origin === 'issued' && inv.status !== 'draft';
  const set = (u: Partial<Invoice>) => setInv((x) => ({ ...x, ...u }));
  const t = invoiceTotals(inv);
  const problems = inv.origin === 'issued' && inv.status === 'draft' ? [...profileProblems(profile), ...invoiceProblems(inv, all)] : [];

  const pickClient = (id: string) => {
    const cl = (data.clients ?? []).find((x) => x.id === id);
    if (!cl) return;
    const client: Party & { isBusiness: boolean } = { name: cl.name, taxId: cl.taxId, address: cl.address, postcode: cl.postcode, city: cl.city, province: cl.province, country: cl.country, email: cl.email, isBusiness: cl.isBusiness };
    const treatment = suggestedTreatment(cl);
    const ret = profile ? suggestedRetencion(profile, cl, inv.issueDate) : 0;
    set({ clientId: cl.id, client, treatment, retencionPct: ret });
    setSaveClient(false);
  };
  const setClient = (u: Partial<Invoice['client']>) => {
    const client = { ...inv.client, ...u };
    const extra: Partial<Invoice> = { client, clientId: undefined };
    if (u.country !== undefined || u.isBusiness !== undefined) {
      extra.treatment = suggestedTreatment(client);
      if (profile) extra.retencionPct = suggestedRetencion(profile, client, inv.issueDate);
    }
    set(extra);
  };
  const setLine = (id: string, u: Partial<InvoiceLine>) => set({ lines: inv.lines.map((l) => (l.id === id ? { ...l, ...u } : l)) });

  /** The data with this invoice saved (and its client added to the client list). */
  const build = (extra?: Partial<Invoice>) => {
    let next: Invoice = { ...inv, ...extra, updatedAt: new Date().toISOString() };
    let out = data;
    if (saveClient && next.client.name.trim() && !next.clientId) {
      const id = newId();
      out = upsert(out, 'clients', { id, ...next.client, updatedAt: next.updatedAt });
      next = { ...next, clientId: id };
    }
    return { out: upsert(out, 'invoices', next), next };
  };
  const persist = (extra?: Partial<Invoice>) => {
    const { out, next } = build(extra);
    replaceData(out);
    setInv(next);
    setSaveClient(false);
    return next;
  };

  const save = () => {
    if (inv.origin === 'logged' && !inv.fullNumber?.trim()) return toast(tr('Add the invoice number'));
    persist();
    toast(inv.origin === 'logged' ? tr('Invoice saved') : tr('Draft saved'));
    router.back();
  };
  const issue = () => {
    if (confirm !== 'issue') return setConfirm('issue');
    setConfirm(null);
    const { out, next } = build();
    const r = issueInvoice(out, next.id, new Date());
    if (!r.ok) {
      replaceData(out);
      setInv(next);
      return toast(tr(r.problems[0]));
    }
    replaceData(r.data);
    setInv(r.invoice);
    setSaveClient(false);
    toast(tr('Invoice {n} issued', { n: r.invoice.fullNumber ?? '' }));
  };
  const voidIt = () => {
    if (confirm !== 'void') return setConfirm('void');
    setConfirm(null);
    replaceData((d) => cancelInvoice(d, inv.id, new Date()));
    set({ status: 'cancelled' });
    toast(tr('Invoice voided'));
  };
  const del = () => {
    if (confirm !== 'delete') return setConfirm('delete');
    const before = data;
    replaceData((d) => remove(d, 'invoices', inv.id));
    toast(tr('Invoice deleted'), () => replaceData(before));
    router.back();
  };
  const togglePaid = () => {
    const paidDate = inv.paidDate ? undefined : today();
    if (isNew) return set({ paidDate });
    persist({ paidDate });
    toast(paidDate ? tr('Marked as paid') : tr('Marked as unpaid'));
  };
  const pdf = () =>
    sharePdf(invoiceHtml(inv, profile, getLanguage()), `${inv.fullNumber ?? tr('Draft')}.pdf`).catch(() => toast(tr('Couldn’t make the PDF')));

  const title = isNew ? (inv.origin === 'logged' ? tr('Log an invoice') : inv.rectifies ? tr('Corrective invoice') : tr('New invoice')) : inv.fullNumber ?? tr('Draft invoice');
  const statusChip =
    inv.status === 'cancelled' ? (
      <Chip label={tr('Voided')} color={c.danger} bg={c.danger + '22'} />
    ) : inv.status === 'draft' ? (
      <Chip label={tr('Draft')} />
    ) : inv.paidDate ? (
      <Chip label={tr('Paid')} color={c.save} bg={c.saveSoft} />
    ) : (
      <Chip label={tr('Unpaid')} color={taxText(c)} bg={c.taxSoft} />
    );

  return (
    <Screen>
      <PageHeader title={title} right={!isNew ? statusChip : undefined} />

      {inv.origin === 'logged' && isNew && (
        <T v="sub">{tr('For invoices you made with another program or your gestor. They count towards Modelo 130 and 303 here; nothing is sent anywhere.')}</T>
      )}
      {locked && (
        <View style={softBox(c, c.accentSoft)}>
          <T v="bold">{inv.status === 'cancelled' ? tr('This invoice was voided') : tr('Issued invoices can’t be changed')}</T>
          <T v="sub">{tr('To fix a mistake, make a corrective invoice. It keeps the record trail Hacienda requires.')}</T>
        </View>
      )}

      <Card style={{ gap: 12 }}>
        <T v="label">{tr('Client')}</T>
        {!locked && (data.clients ?? []).length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[...(data.clients ?? [])]
              .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
              .slice(0, 6)
              .map((cl) => (
                <Pill key={cl.id} label={cl.name} on={inv.clientId === cl.id} onPress={() => pickClient(cl.id)} />
              ))}
          </View>
        )}
        <Field label={tr('Name')}>
          <TextField value={inv.client.name} onChangeText={(name) => !locked && setClient({ name })} label={tr('Client name')} placeholder={tr('Cliente SL')} />
        </Field>
        {!locked && (
          <ToggleRow title={tr('Business or professional')} value={inv.client.isBusiness} onChange={(isBusiness) => setClient({ isBusiness })} />
        )}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 2 }}>
            <Field label={tr('NIF / VAT')}>
              <TextField value={inv.client.taxId} onChangeText={(taxId) => !locked && setClient({ taxId })} label={tr('Client tax id')} plain />
            </Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label={tr('Country')}>
              <TextField value={inv.client.country} onChangeText={(v) => !locked && setClient({ country: v.toUpperCase().slice(0, 2) })} label={tr('Country code')} plain />
            </Field>
          </View>
        </View>
        {(inv.client.isBusiness || inv.client.address) && (
          <>
            <Field label={tr('Street address')}>
              <TextField value={inv.client.address ?? ''} onChangeText={(address) => !locked && setClient({ address })} label={tr('Street address')} />
            </Field>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <TextField value={inv.client.postcode ?? ''} onChangeText={(postcode) => !locked && setClient({ postcode })} label={tr('Postcode')} placeholder={tr('Postcode')} plain />
              </View>
              <View style={{ flex: 2 }}>
                <TextField value={inv.client.city ?? ''} onChangeText={(city) => !locked && setClient({ city })} label={tr('Town')} placeholder={tr('Town')} />
              </View>
            </View>
          </>
        )}
        {!locked && !inv.clientId && inv.client.name.trim() !== '' && (
          <ToggleRow title={tr('Save to my clients')} value={saveClient} onChange={setSaveClient} />
        )}
      </Card>

      <Card style={{ gap: 12 }}>
        <T v="label">{tr('Invoice')}</T>
        {inv.origin === 'logged' ? (
          <Field label={tr('Invoice number')}>
            <TextField value={inv.fullNumber ?? ''} onChangeText={(fullNumber) => set({ fullNumber })} label={tr('Invoice number')} placeholder="2026-014" plain />
          </Field>
        ) : (
          !locked &&
          !inv.rectifies && (
            <Choice<string>
              options={[
                { value: 'F1', label: typeLabel('F1') },
                { value: 'F2', label: typeLabel('F2') },
              ]}
              value={inv.type}
              onChange={(v) => set({ type: v as Invoice['type'] })}
            />
          )
        )}
        {inv.origin === 'issued' && !locked && (
          <T v="sub">
            {tr('Number {series}-… is given when you issue it, in order.', { series: inv.series })}
          </T>
        )}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field label={tr('Issue date')}>
              <DateField value={inv.issueDate} onChange={(d) => !locked && d && set({ issueDate: d })} label={tr('Issue date')} />
            </Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label={tr('Due date')}>
              <DateField value={inv.dueDate} onChange={(dueDate) => set({ dueDate })} label={tr('Due date')} optional />
            </Field>
          </View>
        </View>
        <Field label={tr('Date of the work, if different')} help={tr('Counts for tax on this date. Leave empty if it’s the issue date.')}>
          <DateField value={inv.operationDate} onChange={(operationDate) => !locked && set({ operationDate })} label={tr('Date of the work')} optional />
        </Field>
        {inv.rectifies && (
          <>
            <Field label={tr('Corrects invoice')}>
              <TextField value={inv.rectifies.fullNumber} onChangeText={(fullNumber) => !locked && set({ rectifies: { ...inv.rectifies!, fullNumber } })} label={tr('Corrects invoice')} plain />
            </Field>
            <Field label={tr('Reason for the correction')}>
              <TextField value={inv.rectifies.reason} onChangeText={(reason) => !locked && set({ rectifies: { ...inv.rectifies!, reason } })} label={tr('Reason for the correction')} placeholder={tr('e.g. wrong price on line 2')} />
            </Field>
          </>
        )}
      </Card>

      <Card style={{ gap: 12 }}>
        <T v="label">{tr('Lines')}</T>
        {inv.lines.map((l, i) => (
          <View key={l.id} style={{ gap: 8, paddingTop: i ? 12 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <TextField value={l.description} onChangeText={(description) => !locked && setLine(l.id, { description })} label={tr('Description')} placeholder={tr('What you did or sold')} />
              </View>
              {!locked && inv.lines.length > 1 && (
                <Pressable onPress={() => set({ lines: inv.lines.filter((x) => x.id !== l.id) })} hitSlop={10} accessibilityRole="button" accessibilityLabel={tr('Remove line')}>
                  <Icon name="close" color={c.muted} size={18} />
                </Pressable>
              )}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <QtyField value={l.quantity} onChange={(quantity) => !locked && setLine(l.id, { quantity })} allowNegative={!!inv.rectifies} />
              </View>
              <View style={{ flex: 2 }}>
                <AmountField value={l.unitPrice} onChange={(v) => !locked && setLine(l.id, { unitPrice: v ?? 0 })} label={tr('Price per unit, before IVA')} placeholder={tr('Price')} />
              </View>
            </View>
            {inv.treatment === 'standard' && !locked && (
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                {IVA_RATES.map((r) => (
                  <Pill key={r} label={`IVA ${r}%`} on={l.ivaRate === r} onPress={() => setLine(l.id, { ivaRate: r as IvaRate })} />
                ))}
              </View>
            )}
          </View>
        ))}
        {!locked && (
          <OutlineButton
            label={tr('+ Add a line')}
            onPress={() => set({ lines: [...inv.lines, { id: newId(), description: '', quantity: 1, unitPrice: 0, ivaRate: profile?.defaultIvaRate ?? 21 }] })}
          />
        )}
      </Card>

      <Card style={{ gap: 12 }}>
        <T v="label">{tr('Tax')}</T>
        {!locked && (
          <Field label={tr('IVA')}>
            <Choice<IvaTreatment> options={TREATMENTS.map((k) => ({ value: k, label: treatmentLabel(k) }))} value={inv.treatment} onChange={(treatment) => set({ treatment })} />
          </Field>
        )}
        <T v="sub">{inv.treatment === 'standard' ? treatmentHelp('standard') : treatmentNote(inv)}</T>
        {!locked && (
          <Field label={tr('IRPF retención')} help={tr('Professionals invoicing Spanish businesses: 15%, or 7% in your first three years. Not for private clients or clients abroad.')}>
            <Choice<string>
              options={[0, 7, 15, 19].map((p) => ({ value: String(p), label: p ? `${p}%` : tr('None') }))}
              value={String(inv.retencionPct)}
              onChange={(v) => set({ retencionPct: Number(v) })}
            />
          </Field>
        )}
        <Field label={tr('Notes on the invoice (optional)')}>
          <TextField value={inv.notes ?? ''} onChangeText={(notes) => !locked && set({ notes })} label={tr('Notes')} />
        </Field>
      </Card>

      <Card style={{ gap: 2 }}>
        {t.byRate.map((r) => (
          <View key={r.rate}>
            <Line label={inv.treatment === 'standard' ? tr('Base at {r}%', { r: r.rate }) : tr('Base')} value={formatEuro(r.base)} />
            {inv.treatment === 'standard' && <Line label={tr('IVA {r}%', { r: r.rate })} value={formatEuro(r.iva)} />}
          </View>
        ))}
        <Line label={tr('Invoice total')} value={formatEuro(t.total)} bold />
        {t.retencion !== 0 && (
          <>
            <Line label={tr('Retención {p}%', { p: inv.retencionPct })} value={formatEuro(-t.retencion)} />
            <Line label={tr('Client pays')} value={formatEuro(t.toPay)} bold />
          </>
        )}
        <T style={{ fontFamily: fonts.display, fontSize: 26, marginTop: 6 }}>{formatEuro(t.toPay)}</T>
      </Card>

      {problems.length > 0 && (
        <View style={[softBox(c, c.taxSoft), { gap: 4 }]}>
          <T v="bold" color={taxText(c)}>
            {tr('Before you can issue it')}
          </T>
          {problems.map((p) => (
            <T key={p} v="sub">
              • {tr(p)}
            </T>
          ))}
          {profileProblems(profile).length > 0 && <OutlineButton label={tr('Add business details')} onPress={() => router.push('/business')} />}
        </View>
      )}

      {/* Actions */}
      {inv.origin === 'logged' && (
        <>
          <PrimaryButton label={tr('Save invoice')} onPress={save} />
          <OutlineButton label={inv.paidDate ? tr('Mark as unpaid') : tr('Mark as paid')} onPress={togglePaid} />
          {!isNew && <PrimaryButton ghost label={confirm === 'delete' ? tr('Tap again to delete') : tr('Delete')} onPress={del} />}
        </>
      )}
      {inv.origin === 'issued' && inv.status === 'draft' && (
        <>
          <PrimaryButton label={confirm === 'issue' ? tr('Tap again to issue. It can’t be edited after.') : tr('Issue invoice')} onPress={issue} />
          <OutlineButton label={tr('Preview PDF')} onPress={pdf} />
          <PrimaryButton ghost label={tr('Save draft')} onPress={save} />
          {!isNew && <PrimaryButton ghost label={confirm === 'delete' ? tr('Tap again to delete') : tr('Delete draft')} onPress={del} />}
        </>
      )}
      {inv.origin === 'issued' && inv.status === 'issued' && (
        <>
          <PrimaryButton label={tr('Share PDF')} onPress={pdf} />
          <OutlineButton label={inv.paidDate ? tr('Mark as unpaid') : tr('Mark as paid')} onPress={togglePaid} />
          {inv.type !== 'R1' && inv.type !== 'R4' && (
            <OutlineButton label={tr('Correct this invoice')} onPress={() => router.replace({ pathname: '/invoice', params: { rectify: inv.id } })} />
          )}
          <PrimaryButton ghost label={confirm === 'void' ? tr('Tap again: void only if it was never sent') : tr('Void (issued by mistake)')} onPress={voidIt} />
        </>
      )}
      {inv.origin === 'issued' && inv.recordHash && (
        <T v="sub" style={{ fontSize: 14, textAlign: 'center' }}>
          {tr('Veri*factu record {hash}… · waiting to be sent to the AEAT', { hash: inv.recordHash.slice(0, 12) })}
        </T>
      )}
    </Screen>
  );
}

function QtyField({ value, onChange, allowNegative }: { value: number; onChange: (n: number) => void; allowNegative?: boolean }) {
  const { c } = useTheme();
  const [text, setText] = useState(String(value).replace('.', ','));
  const commit = () => {
    const n = Number(text.replace(',', '.'));
    if (Number.isFinite(n) && (allowNegative || n >= 0)) onChange(Math.round(n * 1000) / 1000);
    else setText(String(value).replace('.', ','));
  };
  return (
    <TextInput
      value={text}
      onChangeText={setText}
      onBlur={commit}
      onSubmitEditing={commit}
      keyboardType="numbers-and-punctuation"
      accessibilityLabel={tr('Quantity')}
      placeholder={tr('Qty')}
      placeholderTextColor={c.muted}
      style={{ backgroundColor: c.page, borderRadius: 14, borderWidth: 1.5, borderColor: c.line, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, fontFamily: fonts.bodySemi, color: c.ink }}
    />
  );
}
