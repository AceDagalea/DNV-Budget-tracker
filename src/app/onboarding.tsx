import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { emptyMonth, summarize } from '../lib/budget';
import { centsToInput, formatEuro, parseAmount } from '../lib/money';
import { applyOnboarding } from '../lib/onboarding';
import { useBudget } from '../state/BudgetContext';
import { Icon, LogoMark } from '../ui/Icon';
import { SchemePicker } from '../ui/SchemePicker';
import { Field, TextField } from '../ui/fields';
import { useSync } from '../state/SyncContext';
import { Hero, PrimaryButton, Ring, T, ToggleRow } from '../ui/kit';
import { cardShadow, useTheme } from '../ui/theme';

const COMMON_BILLS = [
  'Rent or mortgage',
  'Electricity',
  'Water',
  'Internet',
  'Phones',
  'Gym',
  'Car insurance',
  'Streaming',
  'Autónomo fee',
];

export default function Onboarding() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { data, currentMonth, tax, setTax, prefs, setPrefs, replaceData } = useBudget();
  const sync = useSync();
  const record = data.months[currentMonth] ?? emptyMonth(currentMonth);
  const [step, setStep] = useState(0);

  // Prefill from what's already there, so running the setup again doesn't start from nothing.
  const [me, setMe] = useState(prefs.me ?? record.incomes[0]?.name ?? '');
  const meIncome = record.incomes.find((i) => i.name === me);
  const partnerItem = record.incomes.find((i) => i.name !== me);
  const [myIncome, setMyIncome] = useState(meIncome ? centsToInput(meIncome.amount) : '');
  const [autonomo, setAutonomo] = useState(!!tax.autonomoIncome || !record.incomes.length);
  const [withPartner, setWithPartner] = useState(prefs.partner ?? !!partnerItem);
  const [partner, setPartner] = useState(partnerItem?.name ?? '');
  const [partnerIncome, setPartnerIncome] = useState(partnerItem ? centsToInput(partnerItem.amount) : '');
  const [bills, setBills] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    COMMON_BILLS.forEach((b) => {
      const found = record.expenses.find((e) => e.name.toLowerCase() === b.toLowerCase());
      out[b] = found ? centsToInput(found.amount) : '';
    });
    return out;
  });

  const people = [
    { name: me.trim(), amount: parseAmount(myIncome) ?? 0 },
    ...(withPartner ? [{ name: partner.trim(), amount: parseAmount(partnerIncome) ?? 0 }] : []),
  ].filter((p) => p.name);
  const billList = Object.entries(bills)
    .map(([name, v]) => ({ name, amount: parseAmount(v) ?? 0 }))
    .filter((b) => b.amount > 0);
  const preview = applyOnboarding(data, currentMonth, { people, bills: billList }).months[currentMonth];
  const s = summarize(preview);

  const finish = (then?: '/modelo130-import') => {
    replaceData((d) => applyOnboarding(d, currentMonth, { people, bills: billList }));
    if (me.trim()) setPrefs({ me: me.trim() });
    setPrefs({ partner: withPartner && !!partner.trim() });
    if (autonomo && me.trim()) setTax({ autonomoIncome: me.trim() });
    else if (!autonomo && tax.autonomoIncome === me.trim()) setTax({ autonomoIncome: undefined });
    setPrefs({ onboarded: true });
    if (then) {
      router.replace('/tax');
      router.push(then);
    } else router.replace('/');
  };
  // Past the first quarter, an autónomo has probably filed Modelo 130 already this year.
  const offerImport = autonomo && Number(currentMonth.slice(5, 7)) > 3;
  const skip = () => {
    setPrefs({ onboarded: true });
    router.replace('/');
  };
  const next = () => (step === 3 ? finish() : setStep(step + 1));
  const canContinue = step !== 1 || !!me.trim();

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.page }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 18,
          paddingHorizontal: 18,
          gap: 12,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          {step > 0 ? (
            <Pressable onPress={() => setStep(step - 1)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
              <Icon name="chevronLeft" color={c.ink} size={22} />
            </Pressable>
          ) : (
            <View style={{ width: 22 }} />
          )}
          <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={`Step ${step + 1} of 4`}>
            {[0, 1, 2, 3].map((i) => (
              <View
                key={i}
                style={{ width: i === step ? 22 : 7, height: 7, borderRadius: 4, backgroundColor: i === step ? c.accent : c.line }}
              />
            ))}
          </View>
          <View style={{ width: 22 }} />
        </View>

        {step === 0 && (
          <>
            <View style={{ alignItems: 'center', marginVertical: 14 }}>
              <LogoMark size={72} bg={c.pine} sun={c.tax} />
            </View>
            <Hero>
              <T v="label" color={c.onPineMuted}>
                Bienvenido a Autónomo+
              </T>
              <T v="title" color="#fff" style={{ fontSize: 32, lineHeight: 38, marginTop: 4 }}>
                Your money and taxes, sorted.
              </T>
              <T color={c.onPine} style={{ marginTop: 8 }}>
                See what&apos;s left each month, log business expenses as you spend, and always know what your next Modelo 130 will be.
              </T>
            </Hero>
            {['Quarterly Modelo 130 estimates', 'Business expenses tracked as you go', 'Optional: share a budget with your partner'].map((t) => (
              <View
                key={t}
                style={[
                  { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.card, borderRadius: 16, padding: 14 },
                  cardShadow(c),
                ]}
              >
                <View
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 8,
                    backgroundColor: c.save,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="check" color="#fff" size={15} strokeWidth={3} />
                </View>
                <T v="bold">{t}</T>
              </View>
            ))}
            <T v="label" style={{ marginTop: 6 }}>
              Pick your colours
            </T>
            <SchemePicker />
          </>
        )}

        {step === 1 && (
          <>
            <T v="title">About you</T>
            <T v="sub">Monthly income after tax. You can change this any time.</T>
            <Field label="Your name">
              <TextField value={me} onChangeText={setMe} placeholder="e.g. Ian" label="Your name" />
            </Field>
            <Field label="Your monthly income">
              <TextField
                value={myIncome}
                onChangeText={setMyIncome}
                placeholder="€0"
                label="Your monthly income"
                keyboardType="decimal-pad"
              />
            </Field>
            <ToggleRow title="I'm autónomo" sub="Turns on the Tax tab and business expenses" value={autonomo} onChange={setAutonomo} />
            <ToggleRow
              title="Share a budget with a partner"
              sub="Optional. Adds their income and splits shared bills fairly"
              value={withPartner}
              onChange={setWithPartner}
            />
            {withPartner && (
              <Field label="Partner's name">
                <TextField value={partner} onChangeText={setPartner} placeholder="e.g. Ana" label="Partner's name" />
              </Field>
            )}
            {withPartner && !!partner.trim() && (
              <Field label="Partner's monthly income">
                <TextField
                  value={partnerIncome}
                  onChangeText={setPartnerIncome}
                  placeholder="€0"
                  label="Partner's monthly income"
                  keyboardType="decimal-pad"
                />
              </Field>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <T v="title">Your regular bills</T>
            <T v="sub">Type an amount for each bill you have. They carry over every month. Add others later with +.</T>
            {COMMON_BILLS.map((b) => {
              const on = (parseAmount(bills[b]) ?? 0) > 0;
              return (
                <View
                  key={b}
                  style={[
                    {
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      backgroundColor: c.card,
                      borderRadius: 16,
                      paddingLeft: 14,
                      paddingRight: 8,
                      paddingVertical: 8,
                    },
                    cardShadow(c),
                  ]}
                >
                  <View
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 8,
                      backgroundColor: on ? c.save : c.line,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {on && <Icon name="check" color="#fff" size={15} strokeWidth={3} />}
                  </View>
                  <T v="bold" style={{ flex: 1 }}>
                    {b}
                  </T>
                  <View style={{ width: 110 }}>
                    <TextField
                      value={bills[b]}
                      onChangeText={(v) => setBills({ ...bills, [b]: v })}
                      placeholder="€0"
                      label={`${b} amount`}
                      keyboardType="decimal-pad"
                    />
                  </View>
                </View>
              );
            })}
          </>
        )}

        {step === 3 && (
          <>
            <Hero>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <View style={{ flex: 1 }}>
                  <T v="label" color={c.onPineMuted}>
                    All set
                  </T>
                  <T v="big" color={s.leftover < 0 ? '#FFB4A2' : '#fff'} adjustsFontSizeToFit numberOfLines={1}>
                    {formatEuro(s.leftover)}
                  </T>
                </View>
                <Ring
                  size={80}
                  track="rgba(255,255,255,0.12)"
                  parts={[
                    [s.expenses, c.onPineMuted],
                    [Math.max(s.leftover, 0), c.save],
                  ]}
                />
              </View>
              <T color={c.onPine} style={{ marginTop: 6 }}>
                left to save this month, before day-to-day spending.
              </T>
            </Hero>
            <T v="sub" style={{ marginHorizontal: 2 }}>
              {formatEuro(s.income)} coming in, {formatEuro(s.expenses)} in {preview.expenses.length} bill
              {preview.expenses.length === 1 ? '' : 's'}.
            </T>
            <T v="sub" style={{ marginHorizontal: 2 }}>
              Tap the coral + at the bottom any time to add spending, a bill or an income.
            </T>
            {offerImport && (
              <Pressable
                onPress={() => finish('/modelo130-import')}
                style={[{ backgroundColor: c.card, borderRadius: 18, padding: 14, gap: 4 }, cardShadow(c)]}
                accessibilityRole="button"
              >
                <T v="bold">Already filed Modelo 130 this year?</T>
                <T v="sub">
                  Import those forms and the Tax tab is right for the whole year, without adding the earlier months. Your budget can
                  start from this month.
                </T>
                <T v="bold" color={c.accent} style={{ fontSize: 14, marginTop: 4 }}>
                  Import filed forms
                </T>
              </Pressable>
            )}
          </>
        )}

        <View style={{ marginTop: 'auto', paddingTop: 16, gap: 4 }}>
          <View style={{ opacity: canContinue ? 1 : 0.5 }} pointerEvents={canContinue ? 'auto' : 'none'}>
            <PrimaryButton label={step === 3 ? 'Go to Home' : 'Continue'} onPress={next} />
          </View>
          {step < 3 && <PrimaryButton ghost label="Skip for now" onPress={skip} />}
          {step === 0 && sync.status.kind !== 'unconfigured' && (
            <PrimaryButton ghost label="Already have an account? Sign in" onPress={() => router.push('/account')} />
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
