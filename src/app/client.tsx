import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { tr } from '../i18n';
import { newId } from '../lib/budget';
import { isEu, isValidSpanishTaxId } from '../lib/invoices/nif';
import type { Client } from '../lib/invoices/types';
import { remove, upsert } from '../state/records';
import { useBudget } from '../state/BudgetContext';
import { Choice, Field, TextField } from '../ui/fields';
import { Card, PrimaryButton, Screen, T, ToggleRow } from '../ui/kit';
import { PageHeader } from '../ui/rows';
import { useToast } from '../ui/Toast';
import { useTheme } from '../ui/theme';

const COUNTRIES = ['ES', 'PT', 'FR', 'DE', 'IT', 'NL', 'IE', 'BE', 'GB', 'US', 'CH'];

export default function ClientScreen() {
  const { c } = useTheme();
  const toast = useToast();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data, replaceData } = useBudget();
  const existing = (data.clients ?? []).find((x) => x.id === id);
  const [cl, setCl] = useState<Client>(
    existing ?? { id: newId(), name: '', taxId: '', country: 'ES', isBusiness: true, updatedAt: new Date().toISOString() },
  );
  const set = (u: Partial<Client>) => setCl((x) => ({ ...x, ...u }));
  const spanish = cl.country.toUpperCase() === 'ES';
  const nifBad = spanish && !!cl.taxId.trim() && !isValidSpanishTaxId(cl.taxId);
  const used = (data.invoices ?? []).some((i) => i.clientId === cl.id);

  const save = () => {
    if (!cl.name.trim()) return toast(tr('Add the client’s name'));
    replaceData((d) => upsert(d, 'clients', { ...cl, name: cl.name.trim(), taxId: cl.taxId.trim().toUpperCase(), updatedAt: new Date().toISOString() }));
    toast(tr('Client saved'));
    router.back();
  };
  const del = () => {
    const before = data;
    replaceData((d) => remove(d, 'clients', cl.id));
    toast(tr('Client deleted'), () => replaceData(before));
    router.back();
  };

  return (
    <Screen>
      <PageHeader title={existing ? cl.name || tr('Client') : tr('New client')} />
      <Card style={{ gap: 12 }}>
        <ToggleRow
          title={tr('Business or professional')}
          sub={tr('Off for a private person. Businesses need their NIF and address on the invoice.')}
          value={cl.isBusiness}
          onChange={(isBusiness) => set({ isBusiness })}
        />
        <Field label={tr('Name')}>
          <TextField value={cl.name} onChangeText={(name) => set({ name })} label={tr('Name')} placeholder={tr('Cliente SL')} />
        </Field>
        <Field label={tr('Country')}>
          <Choice options={COUNTRIES.map((k) => ({ value: k, label: k }))} value={cl.country} onChange={(country) => set({ country })} />
          <TextField value={cl.country} onChangeText={(country) => set({ country: country.toUpperCase().slice(0, 2) })} label={tr('Country code')} plain />
        </Field>
        <Field label={spanish ? 'NIF / CIF / NIE' : isEu(cl.country) ? tr('EU VAT number') : tr('Tax id')} help={!spanish && isEu(cl.country) ? tr('With the country prefix, e.g. DE123456789. Check it in the EU VIES service.') : undefined}>
          <TextField value={cl.taxId} onChangeText={(taxId) => set({ taxId })} label={tr('NIF')} error={nifBad} plain />
          {nifBad && (
            <T v="sub" color={c.danger}>
              {tr('This NIF doesn’t look right. Check the letter.')}
            </T>
          )}
        </Field>
        <Field label={tr('Street address')}>
          <TextField value={cl.address ?? ''} onChangeText={(address) => set({ address })} label={tr('Street address')} />
        </Field>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field label={tr('Postcode')}>
              <TextField value={cl.postcode ?? ''} onChangeText={(postcode) => set({ postcode })} label={tr('Postcode')} plain />
            </Field>
          </View>
          <View style={{ flex: 2 }}>
            <Field label={tr('Town')}>
              <TextField value={cl.city ?? ''} onChangeText={(city) => set({ city })} label={tr('Town')} />
            </Field>
          </View>
        </View>
        <Field label={tr('Email')}>
          <TextField value={cl.email ?? ''} onChangeText={(email) => set({ email })} label={tr('Email')} plain />
        </Field>
        <Field label={tr('Notes')}>
          <TextField value={cl.notes ?? ''} onChangeText={(notes) => set({ notes })} label={tr('Notes')} />
        </Field>
      </Card>
      <PrimaryButton label={tr('Save client')} onPress={save} />
      {existing && !used && <PrimaryButton ghost label={tr('Delete client')} onPress={del} />}
    </Screen>
  );
}
