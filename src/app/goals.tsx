import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { tr } from '../i18n';
import { monthLabel, newId } from '../lib/budget';
import { Goal, goalProgress } from '../lib/goals';
import { formatEuro, parseAmount } from '../lib/money';
import { remove, upsert } from '../state/records';
import { useBudget } from '../state/BudgetContext';
import { AmountField, Field, TextField } from '../ui/fields';
import { Card, OutlineButton, PrimaryButton, Screen, T } from '../ui/kit';
import { PageHeader } from '../ui/rows';
import { useToast } from '../ui/Toast';
import { useTheme } from '../ui/theme';

export default function Goals() {
  const { c } = useTheme();
  const toast = useToast();
  const { data, currentMonth, replaceData } = useBudget();
  const goals = data.goals ?? [];
  const [editing, setEditing] = useState<Goal | null>(null);

  const startNew = () => {
    const now = new Date().toISOString();
    setEditing({ id: newId(), name: '', target: 0, saved: 0, createdAt: now, updatedAt: now });
  };
  const save = () => {
    if (!editing) return;
    if (!editing.name.trim() || editing.target <= 0) return toast(tr('Add a name and a target amount'));
    replaceData((d) => upsert(d, 'goals', { ...editing, name: editing.name.trim(), updatedAt: new Date().toISOString() }));
    setEditing(null);
  };
  const addTo = (g: Goal, cents: number) => replaceData((d) => upsert(d, 'goals', { ...g, saved: Math.max(0, g.saved + cents), updatedAt: new Date().toISOString() }));
  const del = (g: Goal) => {
    const before = data;
    replaceData((d) => remove(d, 'goals', g.id));
    toast(tr('Goal deleted'), () => replaceData(before));
    setEditing(null);
  };

  return (
    <Screen>
      <PageHeader title={tr('Savings goals')} />
      <T v="sub">{tr('Set money aside for things that matter: a holiday, a new laptop, a rainy-day fund.')}</T>
      {goals.map((g) => {
        const p = goalProgress(g, currentMonth);
        return (
          <Card key={g.id} style={{ gap: 10 }}>
            <Pressable onPress={() => setEditing(g)} accessibilityRole="button" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <T v="h3">{g.name}</T>
              <T v="amount">
                {formatEuro(g.saved)} / {formatEuro(g.target)}
              </T>
            </Pressable>
            <View style={{ height: 8, borderRadius: 8, backgroundColor: c.line, overflow: 'hidden' }}>
              <View style={{ width: `${p.pct}%`, height: '100%', backgroundColor: p.done ? c.save : c.accent, borderRadius: 8 }} />
            </View>
            <T v="sub">
              {p.done
                ? tr('Reached! 🎉')
                : p.perMonth !== undefined
                  ? tr('{x} a month to reach it by {m}', { x: formatEuro(p.perMonth), m: monthLabel(g.by!) })
                  : tr('{x} to go', { x: formatEuro(p.left) })}
            </T>
            {!p.done && <QuickAdd onAdd={(v) => addTo(g, v)} />}
          </Card>
        );
      })}
      {goals.length === 0 && !editing && (
        <Card>
          <T v="sub">{tr('No goals yet.')}</T>
        </Card>
      )}

      {editing ? (
        <Card style={{ gap: 12 }}>
          <Field label={tr('Goal')}>
            <TextField value={editing.name} onChangeText={(name) => setEditing({ ...editing, name })} label={tr('Goal')} placeholder={tr('e.g. Emergency fund')} />
          </Field>
          <Field label={tr('Target')}>
            <AmountField value={editing.target || null} onChange={(v) => setEditing({ ...editing, target: v ?? 0 })} label={tr('Target')} />
          </Field>
          <Field label={tr('Already saved')}>
            <AmountField value={editing.saved} onChange={(v) => setEditing({ ...editing, saved: v ?? 0 })} label={tr('Already saved')} />
          </Field>
          <Field label={tr('By (optional, YYYY-MM)')}>
            <TextField
              value={editing.by ?? ''}
              onChangeText={(by) => setEditing({ ...editing, by: /^\d{4}-\d{2}$/.test(by) ? by : by || undefined })}
              label={tr('By (optional, YYYY-MM)')}
              placeholder="2027-06"
              plain
            />
          </Field>
          <PrimaryButton label={tr('Save goal')} onPress={save} />
          {goals.some((g) => g.id === editing.id) && <PrimaryButton ghost label={tr('Delete goal')} onPress={() => del(editing)} />}
          <PrimaryButton ghost label={tr('Cancel')} onPress={() => setEditing(null)} />
        </Card>
      ) : (
        <OutlineButton label={tr('+ New goal')} onPress={startNew} />
      )}
    </Screen>
  );
}

function QuickAdd({ onAdd }: { onAdd: (cents: number) => void }) {
  const [text, setText] = useState('');
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
      <View style={{ flex: 1 }}>
        <TextField value={text} onChangeText={setText} label={tr('Amount to add')} placeholder={tr('Add money')} keyboardType="decimal-pad" />
      </View>
      <OutlineButtonSmall
        label={tr('Add')}
        onPress={() => {
          const v = parseAmount(text);
          if (v) onAdd(v);
          setText('');
        }}
      />
    </View>
  );
}

function OutlineButtonSmall({ label, onPress }: { label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ paddingHorizontal: 18, paddingVertical: 13, borderRadius: 14, backgroundColor: c.accent }, pressed && { opacity: 0.8 }]} accessibilityRole="button">
      <T v="bold" color="#fff">
        {label}
      </T>
    </Pressable>
  );
}
