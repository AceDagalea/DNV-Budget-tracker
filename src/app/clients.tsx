import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { tr } from '../i18n';
import { invoiceTotals } from '../lib/invoices/calc';
import { formatEuro } from '../lib/money';
import { useBudget } from '../state/BudgetContext';
import { TextField } from '../ui/fields';
import { Avatar, Card, OutlineButton, Screen, T } from '../ui/kit';
import { PageHeader } from '../ui/rows';
import { personColor, useTheme } from '../ui/theme';

export default function Clients() {
  const { c } = useTheme();
  const { data } = useBudget();
  const [q, setQ] = useState('');
  const clients = [...(data.clients ?? [])]
    .filter((x) => !q.trim() || `${x.name} ${x.taxId}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  const billed = (id: string) =>
    (data.invoices ?? []).filter((i) => i.clientId === id && i.status === 'issued').reduce((t, i) => t + invoiceTotals(i).base, 0);

  return (
    <Screen>
      <PageHeader title={tr('Clients')} />
      <TextField value={q} onChangeText={setQ} label={tr('Search clients')} placeholder={tr('Search by name or NIF')} />
      <OutlineButton label={tr('+ New client')} onPress={() => router.push('/client')} />
      <Card style={{ paddingVertical: 4, paddingHorizontal: 14 }}>
        {clients.length === 0 && (
          <T v="sub" style={{ paddingVertical: 14 }}>
            {tr('No clients yet. They’re saved here when you add them, ready for the next invoice.')}
          </T>
        )}
        {clients.map((cl, i) => (
          <Pressable
            key={cl.id}
            onPress={() => router.push({ pathname: '/client', params: { id: cl.id } })}
            style={({ pressed }) => [
              { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.line },
              pressed && { opacity: 0.7 },
            ]}
            accessibilityRole="button"
          >
            <Avatar name={cl.name || '?'} color={personColor(c, i).solid} size={34} />
            <View style={{ flex: 1 }}>
              <T v="bold" numberOfLines={1}>
                {cl.name}
              </T>
              <T v="sub" numberOfLines={1}>
                {[cl.taxId, cl.city, cl.country !== 'ES' ? cl.country : ''].filter(Boolean).join(' · ')}
              </T>
            </View>
            <T v="amount" style={{ fontSize: 16 }}>
              {formatEuro(billed(cl.id))}
            </T>
          </Pressable>
        ))}
      </Card>
    </Screen>
  );
}
