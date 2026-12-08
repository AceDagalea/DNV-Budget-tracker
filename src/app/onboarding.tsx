import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { emptyMonth, summarize } from '../lib/budget';
import { centsToInput, formatEuro, parseAmount } from '../lib/money';
import { DEFAULT_BILLS, applyOnboarding } from '../lib/onboarding';
import { tr } from '../i18n';
import { useBudget } from '../state/BudgetContext';
import { Icon, LogoMark } from '../ui/Icon';
import { SchemePicker } from '../ui/SchemePicker';
import { Field, TextField } from '../ui/fields';
import { useSync } from '../state/SyncContext';
import { Chip, Hero, OutlineButton, PrimaryButton, Ring, T, ToggleRow } from '../ui/kit';
import { cardShadow, useTheme } from '../ui/theme';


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
  // The usual bills, ready to fill in, plus any the household already has. Removable; extra ones can be added.
  const [billNames, setBillNames] = useState<string[]>(() => {
    const names = DEFAULT_BILLS.map((b) => tr(b.name));
    record.expenses.forEach((e) => !names.some((n) => n.toLowerCase() === e.name.toLowerCase()) && names.push(e.name));
    return names;
  });
  const [bills, setBills] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    record.expenses.forEach((e) => (out[e.name] = centsToInput(e.amount)));
    return out;
  });
  const [newBill, setNewBill] = useState('');
  const amountFor = (name: string) => bills[name] ?? bills[Object.keys(bills).find((k) => k.toLowerCase() === name.toLowerCase()) ?? ''] ?? '';
  const businessOf = (name: string) => DEFAULT_BILLS.find((b) => tr(b.name).toLowerCase() === name.toLowerCase())?.businessPercent;

  const people = [
    { name: me.trim(), amount: parseAmount(myIncome) ?? 0 },
    ...(withPartner ? [{ name: partner.trim(), amount: parseAmount(partnerIncome) ?? 0 }] : []),
  ].filter((p) => p.name);
  const billList = billNames
    .map((name) => ({ name, amount: parseAmount(amountFor(name)) ?? 0, businessPercent: businessOf(name) }))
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
            <Pressable onPress={() => setStep(step - 1)} hitSlop={10} accessibilityRole="button" accessibilityLabel={tr('Back')}>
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
                {tr('Your money and taxes, sorted.')}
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
              {tr('Pick your colours')}
            </T>
            <SchemePicker />
          </>
        )}

        {step === 1 && (
          <>
            <T v="title">{tr('About you')}</T>
            <T v="sub">{tr('Monthly income after tax. You can change this any time.')}</T>
            <Field label={tr('Your name')}>
              <TextField value={me} onChangeText={setMe} placeholder={tr('e.g. Ian')} label={tr('Your name')} />
            </Field>
            <Field label={tr('Your monthly income')}>
              <TextField
                value={myIncome}
                onChangeText={setMyIncome}
                placeholder="€0"
                label={tr('Your monthly income')}
                keyboardType="decimal-pad"
              />
            </Field>
            <ToggleRow title={tr('I’m autónomo')} sub={tr('Turns on the Tax tab and business expenses')} value={autonomo} onChange={setAutonomo} />
            <ToggleRow
              title={tr('Share a budget with a partner')}
              sub={tr('Optional. Adds their income and splits shared bills fairly')}
              value={withPartner}
              onChange={setWithPartner}
            />
            {withPartner && (
              <Field label={tr('Partner’s name')}>
                <TextField value={partner} onChangeText={setPartner} placeholder={tr('e.g. Ana')} label={tr('Partner’s name')} />
              </Field>
            )}
            {withPartner && !!partner.trim() && (
              <Field label={tr('Partner’s monthly income')}>
                <TextField
                  value={partnerIncome}
                  onChangeText={setPartnerIncome}
                  placeholder="€0"
                  label={tr('Partner’s monthly income')}
                  keyboardType="decimal-pad"
                />
              </Field>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <T v="title">{tr('Your regular bills')}</T>
            <T v="sub">{tr('Type an amount for each bill you have; leave the rest empty. They carry over every month. Business ones are marked, and you can change the share later.')}</T>
            {billNames.map((b) => {
              const on = (parseAmount(amountFor(b)) ?? 0) > 0;
              const biz = businessOf(b);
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
                  <View style={{ flex: 1, gap: 3 }}>
                    <T v="bold">{b}</T>
                    {biz ? <Chip label={tr('{p}% business', { p: biz })} color={c.save} bg={c.saveSoft} /> : null}
                  </View>
                  <View style={{ width: 110 }}>
                    <TextField
                      value={amountFor(b)}
                      onChangeText={(v) => setBills({ ...bills, [b]: v })}
                      placeholder="€0"
                      label={`${b} amount`}
                      keyboardType="decimal-pad"
                    />
                  </View>
                  <Pressable
                    onPress={() => setBillNames(billNames.filter((n) => n !== b))}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={tr('Remove {name}', { name: b })}
                  >
                    <Icon name="close" color={c.muted} size={16} />
                  </Pressable>
                </View>
              );
            })}
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <TextField value={newBill} onChangeText={setNewBill} label={tr('Another bill')} placeholder={tr('Another bill, e.g. Coworking')} />
              </View>
              <View style={{ width: 90 }}>
                <OutlineButton
                  label={tr('Add')}
                  onPress={() => {
                    const n = newBill.trim();
                    if (n && !billNames.some((x) => x.toLowerCase() === n.toLowerCase())) setBillNames([...billNames, n]);
                    setNewBill('');
                  }}
                />
              </View>
            </View>
          </>
        )}

        {step === 3 && (
          <>
            <Hero>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <View style={{ flex: 1 }}>
                  <T v="label" color={c.onPineMuted}>
                    {tr('All set')}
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
              {tr('Tap the coral + at the bottom any time to add spending, a bill or an income.')}
            </T>
            {offerImport && (
              <Pressable
                onPress={() => finish('/modelo130-import')}
                style={[{ backgroundColor: c.card, borderRadius: 18, padding: 14, gap: 4 }, cardShadow(c)]}
                accessibilityRole="button"
              >
                <T v="bold">{tr('Already filed Modelo 130 this year?')}</T>
                <T v="sub">
                  {tr('Import those forms and the Tax tab is right for the whole year, without adding the earlier months. Your budget can start from this month.')}
                </T>
                <T v="bold" color={c.accent} style={{ fontSize: 14, marginTop: 4 }}>
                  {tr('Import filed forms')}
                </T>
              </Pressable>
            )}
          </>
        )}

        <View style={{ marginTop: 'auto', paddingTop: 16, gap: 4 }}>
          <View style={{ opacity: canContinue ? 1 : 0.5 }} pointerEvents={canContinue ? 'auto' : 'none'}>
            <PrimaryButton label={step === 3 ? 'Go to Home' : 'Continue'} onPress={next} />
          </View>
          {step < 3 && <PrimaryButton ghost label={tr('Skip for now')} onPress={skip} />}
          {step === 0 && sync.status.kind !== 'unconfigured' && (
            <PrimaryButton ghost label={tr('Already have an account? Sign in')} onPress={() => router.push('/account')} />
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
