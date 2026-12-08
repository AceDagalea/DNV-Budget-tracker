import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { tr } from '../i18n';
import { isValidSpanishTaxId } from '../lib/invoices/nif';
import type { BusinessProfile, IvaRate } from '../lib/invoices/types';
import { useBudget } from '../state/BudgetContext';
import { Choice, DateField, Field, TextField } from '../ui/fields';
import { Card, PrimaryButton, Screen, T, ToggleRow } from '../ui/kit';
import { PageHeader } from '../ui/rows';
import { useToast } from '../ui/Toast';
import { useTheme } from '../ui/theme';

const empty = (): BusinessProfile => ({ name: '', taxId: '', country: 'ES', professional: true, defaultIvaRate: 21, paymentDays: 30 });

/** The autónomo's own details, printed on every invoice (RD 1619/2012 art. 6.1.c–e). */
export default function BusinessScreen() {
  const { c } = useTheme();
  const toast = useToast();
  const { data, replaceData } = useBudget();
  const [p, setP] = useState<BusinessProfile>(data.business ?? empty());
  const set = (u: Partial<BusinessProfile>) => setP((x) => ({ ...x, ...u }));
  const nifBad = !!p.taxId.trim() && !isValidSpanishTaxId(p.taxId);

  const save = () => {
    replaceData((d) => ({ ...d, business: { ...p, name: p.name.trim(), taxId: p.taxId.toUpperCase().replace(/[\s.-]/g, '') } }));
    toast(tr('Business details saved'));
    router.back();
  };

  return (
    <Screen>
      <PageHeader title={tr('Business details')} />
      <T v="sub">{tr('Printed on your invoices. Spanish law requires your full name, NIF and address on every invoice.')}</T>
      <Card style={{ gap: 12 }}>
        <Field label={tr('Full name or business name')}>
          <TextField value={p.name} onChangeText={(name) => set({ name })} label={tr('Full name or business name')} placeholder={tr('María García López')} />
        </Field>
        <Field label={tr('Trading name (optional)')}>
          <TextField value={p.tradeName ?? ''} onChangeText={(tradeName) => set({ tradeName })} label={tr('Trading name (optional)')} />
        </Field>
        <Field label={tr('NIF / NIE')}>
          <TextField value={p.taxId} onChangeText={(taxId) => set({ taxId })} label={tr('NIF')} placeholder="12345678Z" error={nifBad} plain />
          {nifBad && (
            <T v="sub" color={c.danger}>
              {tr('This NIF doesn’t look right. Check the letter.')}
            </T>
          )}
        </Field>
        <Field label={tr('Street address')}>
          <TextField value={p.address ?? ''} onChangeText={(address) => set({ address })} label={tr('Street address')} placeholder={tr('Calle Mayor 1, 2ºA')} />
        </Field>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field label={tr('Postcode')}>
              <TextField value={p.postcode ?? ''} onChangeText={(postcode) => set({ postcode })} label={tr('Postcode')} placeholder="29001" plain />
            </Field>
          </View>
          <View style={{ flex: 2 }}>
            <Field label={tr('Town')}>
              <TextField value={p.city ?? ''} onChangeText={(city) => set({ city })} label={tr('Town')} placeholder={tr('Málaga')} />
            </Field>
          </View>
        </View>
        <Field label={tr('Province')}>
          <TextField value={p.province ?? ''} onChangeText={(province) => set({ province })} label={tr('Province')} placeholder={tr('Málaga')} />
        </Field>
        <Field label={tr('Email')}>
          <TextField value={p.email ?? ''} onChangeText={(email) => set({ email })} label={tr('Email')} plain />
        </Field>
        <Field label={tr('Phone')}>
          <TextField value={p.phone ?? ''} onChangeText={(phone) => set({ phone })} label={tr('Phone')} plain />
        </Field>
        <Field label={tr('IBAN')} help={tr('Shown on invoices so clients can pay by transfer.')}>
          <TextField value={p.iban ?? ''} onChangeText={(iban) => set({ iban })} label={tr('IBAN')} placeholder={tr('ES00 0000 0000 0000 0000 0000')} plain />
        </Field>
      </Card>

      <Card style={{ gap: 12 }}>
        <ToggleRow
          title={tr('Professional activity')}
          sub={tr('Professionals (sección 2ª of the IAE: designers, consultants, translators…) apply IRPF retención on invoices to Spanish businesses.')}
          value={p.professional}
          onChange={(professional) => set({ professional })}
        />
        {p.professional && (
          <Field label={tr('Activity start date')} help={tr('New professionals can use 7% retención the year they start and the next two (art. 101.5 LIRPF). After that it’s 15%.')}>
            <DateField value={p.activityStart} onChange={(activityStart) => set({ activityStart })} label={tr('Activity start date')} optional />
          </Field>
        )}
        <Field label={tr('Usual IVA rate')}>
          <Choice<string>
            options={[21, 10, 4, 0].map((r) => ({ value: String(r), label: `${r}%` }))}
            value={String(p.defaultIvaRate ?? 21)}
            onChange={(v) => set({ defaultIvaRate: Number(v) as IvaRate })}
          />
        </Field>
        <Field label={tr('Payment terms')}>
          <Choice<string>
            options={[0, 15, 30, 60].map((d) => ({ value: String(d), label: d ? tr('{n} days', { n: d }) : tr('On receipt') }))}
            value={String(p.paymentDays ?? 30)}
            onChange={(v) => set({ paymentDays: Number(v) })}
          />
        </Field>
        <Field label={tr('Invoice footer (optional)')}>
          <TextField value={p.footer ?? ''} onChangeText={(footer) => set({ footer })} label={tr('Invoice footer (optional)')} />
        </Field>
      </Card>
      <PrimaryButton label={tr('Save')} onPress={save} />
    </Screen>
  );
}
