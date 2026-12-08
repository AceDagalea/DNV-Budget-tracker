import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, TextInput, View } from 'react-native';

import { LineItem, monthKey, newId } from '../lib/budget';
import { CATEGORIES } from '../lib/categories';
import { formatEuro, parseSignedAmount } from '../lib/money';
import { isPremium } from '../lib/premium';
import { ReceiptField, ScannedReceipt, linesTotal } from '../lib/receipts/receipt';
import { ScanError } from '../lib/scan/common';
import { NEEDS_TEST_BUILD, ocrAvailable } from '../lib/scan/onDevice';
import { ScannerConfig, effectiveMode, isAiMode, loadScannerConfig, scanReceipt } from '../lib/scan/scanner';
import { useAiConsent } from '../features/AiConsent';
import { useBudget } from '../state/BudgetContext';
import { Icon } from '../ui/Icon';
import { AmountField, Field, TextField } from '../ui/fields';
import { Card, Chip, IconButton, OutlineButton, Pill, PrimaryButton, Screen, T, softBox } from '../ui/kit';
import { useToast } from '../ui/Toast';
import { cardShadow, fonts, personColor, taxText, useTheme } from '../ui/theme';
import { tr } from '../i18n';

type Step =
  | { at: 'start' }
  | { at: 'scanning'; uri?: string }
  | { at: 'error'; message: string; uri?: string }
  | { at: 'review'; uri?: string };

type EditLine = { key: string; name: string; amount: string; unsure?: boolean };

const CHECK = 'Not sure this was read right. Check it against the receipt.';

const toInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
const today = () => new Date().toISOString().slice(0, 10);

/** A receipt line price as typed: "4,35", or "-1,50" for a discount. */
const lineCents = parseSignedAmount;

/** Scan a grocery receipt: take or pick a photo, check what was read, save it as spending. */
export default function ReceiptScreen() {
  const { c } = useTheme();
  const toast = useToast();
  const { data, currentMonth, prefs, saveItem, replaceData } = useBudget();
  const [config, setConfig] = useState<ScannerConfig | null>(null);
  const mode = config ? effectiveMode(config, isPremium(prefs)) : null;
  const noOcr = mode === 'free' && !ocrAvailable();
  const [step, setStep] = useState<Step>({ at: 'start' });
  const consent = useAiConsent();

  // Review fields
  const [name, setName] = useState('Groceries');
  const [shop, setShop] = useState('');
  const [date, setDate] = useState(today());
  const [total, setTotal] = useState<number | null>(null);
  const [lines, setLines] = useState<EditLine[]>([]);
  const [category, setCategory] = useState('food');
  const [paidFrom, setPaidFrom] = useState<string | undefined>(prefs.me);
  const [problem, setProblem] = useState<string | null>(null);
  /** Fields the reader wasn't sure about; each one clears once it's edited. */
  const [unsure, setUnsure] = useState<ReceiptField[]>([]);
  const sure = (f: ReceiptField) => setUnsure((u) => u.filter((x) => x !== f));

  useEffect(() => {
    loadScannerConfig().then(setConfig);
  }, []);

  const people = useMemo(() => {
    const out: string[] = [];
    (data.months[currentMonth]?.incomes ?? []).forEach((i) => !out.includes(i.name) && out.push(i.name));
    return out;
  }, [data, currentMonth]);

  const linesSum = linesTotal(lines.map((l) => ({ amount: lineCents(l.amount) ?? 0 })));
  const mismatch = total !== null && lines.length > 0 && linesSum !== total;
  // Once the lines add up, they no longer need a check.
  const toCheck = unsure.filter((f) => f !== 'lines' || mismatch);

  const fill = (r: ScannedReceipt) => {
    setShop(r.shop);
    setName(r.shop ? `Groceries · ${r.shop}` : 'Groceries');
    setDate(r.date ?? today());
    setTotal(r.total);
    setLines(
      r.lines.map((l, i) => ({ key: String(i), name: l.name, amount: (l.amount < 0 ? '-' : '') + toInput(Math.abs(l.amount)), unsure: l.unsure })),
    );
    setUnsure(r.unsure ?? []);
  };

  const pick = async (source: 'camera' | 'library') => {
    if (!config || !mode) return;
    // AI reading sends the photo to Anthropic: ask first (once per device).
    if (isAiMode(mode) && !(await consent.ensure())) return;
    let uri: string | undefined;
    let width = 0;
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return setStep({ at: 'error', message: 'Camera access is off. Turn it on in your phone settings, or choose a photo instead.' });
      const res = await ImagePicker.launchCameraAsync({ mediaTypes: 'images', quality: 0.9 });
      if (res.canceled) return;
      uri = res.assets[0].uri;
      width = res.assets[0].width;
    } else {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 0.9 });
      if (res.canceled) return;
      uri = res.assets[0].uri;
      width = res.assets[0].width;
    }
    run(uri, width);
  };

  const run = async (uri: string | undefined, width = 0) => {
    if (!config || !mode) return;
    setStep({ at: 'scanning', uri });
    try {
      const receipt = await scanReceipt(uri ? { uri, pdf: false, width } : null, mode, config);
      fill(receipt);
      setStep({ at: 'review', uri });
    } catch (e) {
      const message = e instanceof ScanError ? e.message : 'Something went wrong reading the receipt. Try again.';
      setStep({ at: 'error', message, uri });
    }
  };

  const save = () => {
    setProblem(null);
    if (!total || total <= 0) return setProblem('Enter the total paid');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setProblem('Enter the date as YYYY-MM-DD');
    const finalName = name.trim() || 'Groceries';
    const receiptLines = lines
      .map((l) => {
        const cents = lineCents(l.amount);
        return cents === null || !l.name.trim() ? null : { name: l.name.trim(), amount: cents };
      })
      .filter((l): l is { name: string; amount: number } => l !== null);
    const item: LineItem = {
      id: newId(),
      name: finalName,
      amount: total,
      category,
      date,
      receipt: { shop: shop.trim() || undefined, lines: receiptLines },
    };
    if (paidFrom && people.includes(paidFrom)) item.paidFrom = paidFrom;
    const [y, m, d] = date.split('-').map(Number);
    const month = monthKey(new Date(y, m - 1, d));
    const before = data;
    saveItem(month, 'oneOffs', item);
    router.back();
    toast(tr('Added {name} · {x}', { name: finalName, x: formatEuro(total) }), () => replaceData(before));
  };

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <IconButton icon="chevronLeft" label={tr('Back')} onPress={() => router.back()} />
      <T v="title" style={{ flex: 1 }}>
        {tr('Scan receipt')}
      </T>
      {mode && <Chip label={mode === 'free' ? 'Free' : mode === 'sample' ? 'Practice' : 'AI reading'} color={taxText(c)} bg={c.taxSoft} />}
    </View>
  );

  if (step.at === 'start' || step.at === 'scanning' || step.at === 'error') {
    return (
      <Screen>
        {header}
        {step.at === 'scanning' ? (
          <Card style={{ alignItems: 'center', gap: 14, paddingVertical: 24 }}>
            {step.uri && <Image source={{ uri: step.uri }} style={{ width: 140, height: 200, borderRadius: 14 }} resizeMode="cover" />}
            <ActivityIndicator color={c.accent} />
            <T v="bold">{tr('Reading the receipt…')}</T>
            <T v="sub">{mode === 'free' ? 'This takes a second or two.' : 'This takes about 5 to 15 seconds.'}</T>
          </Card>
        ) : (
          <>
            <Card style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Icon name="receipt" color={c.icon} size={26} />
                <T v="h3" style={{ flex: 1 }}>
                  {tr('Add groceries from a photo')}
                </T>
              </View>
              <T v="sub">
                {tr('Lay the receipt flat, fit the whole thing in the frame, and avoid shadows. You can check and fix everything before it’s saved.')}
              </T>
            </Card>

            {step.at === 'error' && (
              <View style={softBox(c, c.accentSoft)}>
                <T v="bold" color={c.danger}>
                  {step.message}
                </T>
              </View>
            )}

            {mode === 'sample' && (
              <Pressable onPress={() => router.push('/scan-setup')} style={softBox(c, c.taxSoft)} accessibilityRole="button">
                <T v="bold">{tr('Practice mode')}</T>
                <T v="sub">{tr('Any photo shows a sample Mercadona receipt. Tap to change how scans are read.')}</T>
              </Pressable>
            )}
            {noOcr && (
              <Pressable onPress={() => router.push('/scan-setup')} style={softBox(c, c.taxSoft)} accessibilityRole="button">
                <T v="bold">{tr('Needs the test build')}</T>
                <T v="sub">{NEEDS_TEST_BUILD}</T>
              </Pressable>
            )}

            {!noOcr && <BigButton icon="camera" label={tr('Take a photo')} onPress={() => pick('camera')} />}
            {!noOcr && <BigButton icon="image" label={tr('Choose from photos')} onPress={() => pick('library')} />}
            {(mode === 'sample' || noOcr) && <OutlineButton label={tr('Try the sample receipt')} onPress={() => run(undefined)} />}
          </>
        )}
        {consent.dialog}
      </Screen>
    );
  }

  return (
    <Screen>
      {header}
      {!step.uri && <Chip label={tr('Sample receipt: not read from your photo')} color={taxText(c)} bg={c.taxSoft} />}
      {mode === 'free' && step.uri && (
        <T v="sub">{tr('Read on your phone. Check the lines against the receipt and fix anything that came out wrong.')}</T>
      )}

      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          {step.uri && <Image source={{ uri: step.uri }} style={{ width: 56, height: 80, borderRadius: 10 }} resizeMode="cover" />}
          <View style={{ flex: 1 }}>
            <T v="label">{tr('Total paid')}</T>
            <T v="big">{total !== null ? formatEuro(total) : '—'}</T>
            <T v="sub">
              {shop || 'Unknown shop'} · {lines.length} {lines.length === 1 ? 'line' : 'lines'}
            </T>
          </View>
        </View>
        {toCheck.length > 0 && (
          <View style={softBox(c, c.taxSoft)}>
            <T v="bold" style={{ fontSize: 14 }}>
              Worth a check: {toCheck.map((f) => ({ shop: 'shop name', date: 'date', total: 'total', lines: 'lines' })[f]).join(', ')}
            </T>
            <T v="sub">{tr('These are marked below. Everything else was read with confidence.')}</T>
          </View>
        )}
        <Field label={tr('Name')} help={unsure.includes('shop') ? 'The shop name is a guess. Check it.' : undefined}>
          <TextField
            value={name}
            onChangeText={(t) => {
              setName(t);
              sure('shop');
            }}
            label={tr('Name')}
            placeholder={tr('Groceries')}
          />
        </Field>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field label={unsure.includes('total') ? 'Total · check' : 'Total'}>
              <AmountField
                value={total}
                onChange={(v) => {
                  setTotal(v);
                  sure('total');
                }}
                label={tr('Total')}
              />
            </Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label={unsure.includes('date') ? 'Date · check' : 'Date'}>
              <TextField
                value={date}
                onChangeText={(t) => {
                  setDate(t);
                  sure('date');
                }}
                label={tr('Date')}
                placeholder={tr('YYYY-MM-DD')}
                plain
              />
            </Field>
          </View>
        </View>
        {mismatch && (
          <View style={softBox(c, c.taxSoft)}>
            <T v="bold" style={{ fontSize: 14 }}>
              {tr('The lines add up to {a}, not {b}.', { a: formatEuro(linesSum), b: formatEuro(total ?? 0) })}
            </T>
            <T v="sub">{tr('Check the photo. A missed discount or a misread price is the usual cause.')}</T>
            <View style={{ flexDirection: 'row', marginTop: 8 }}>
              <Pill label={tr('Use {x}', { x: formatEuro(linesSum) })} onPress={() => setTotal(linesSum)} />
            </View>
          </View>
        )}
      </Card>

      <Card style={{ gap: 10 }}>
        <T v="label">{tr('Category')}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {CATEGORIES.map((cat) => (
            <Pill key={cat.id} label={tr(cat.label)} on={category === cat.id} color={cat.color} onPress={() => setCategory(cat.id)} />
          ))}
        </View>
        {people.length > 0 && (
          <>
            <T v="label" style={{ marginTop: 4 }}>
              {tr('Paid by')}
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Pill label={tr('Shared')} on={!paidFrom} onPress={() => setPaidFrom(undefined)} />
              {people.map((p, i) => (
                <Pill key={p} label={p} on={paidFrom === p} color={personColor(c, i).solid} onPress={() => setPaidFrom(p)} />
              ))}
            </View>
          </>
        )}
      </Card>

      <Card style={{ gap: 2, paddingVertical: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}>
          <T v="label" style={{ flex: 1 }}>
            {tr('Receipt lines')}
          </T>
          <Pressable
            onPress={() => setLines((ls) => [...ls, { key: newId(), name: '', amount: '' }])}
            accessibilityRole="button"
            hitSlop={8}
          >
            <T v="bold" color={c.accent} style={{ fontSize: 16 }}>
              + Add line
            </T>
          </Pressable>
        </View>
        {lines.map((l, i) => (
          <View
            key={l.key}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              borderTopWidth: i ? 1 : 0,
              borderTopColor: c.line,
              ...(l.unsure ? { backgroundColor: c.taxSoft, borderRadius: 8, paddingHorizontal: 6 } : null),
            }}
            accessibilityHint={l.unsure ? CHECK : undefined}
          >
            <TextInput
              value={l.name}
              onChangeText={(t) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, name: t, unsure: false } : x)))}
              placeholder={tr('Item')}
              placeholderTextColor={c.muted}
              style={{ flex: 1, paddingVertical: 10, fontFamily: fonts.bodySemi, fontSize: 14, color: c.ink }}
              accessibilityLabel={`Line ${i + 1} name`}
            />
            <TextInput
              value={l.amount}
              onChangeText={(t) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, amount: t, unsure: false } : x)))}
              placeholder="0,00"
              placeholderTextColor={c.muted}
              keyboardType="numbers-and-punctuation"
              style={{
                width: 76,
                textAlign: 'right',
                paddingVertical: 10,
                fontFamily: fonts.bodyBold,
                fontSize: 14,
                color: l.amount.trim().startsWith('-') ? c.save : c.ink,
                fontVariant: ['tabular-nums'],
              }}
              accessibilityLabel={`Line ${i + 1} price`}
            />
            <Pressable
              onPress={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Remove line ${i + 1}`}
            >
              <Icon name="close" color={c.muted} size={16} />
            </Pressable>
          </View>
        ))}
        {lines.length === 0 && <T v="sub">{tr('No lines were read. The total is still saved.')}</T>}
      </Card>

      {problem && (
        <T v="bold" color={c.danger} style={{ textAlign: 'center' }}>
          {problem}
        </T>
      )}
      <PrimaryButton label={tr('Save {x} as spending', { x: total ? formatEuro(total) : '' })} onPress={save} />
      <PrimaryButton ghost label={tr('Scan another')} onPress={() => setStep({ at: 'start' })} />
    </Screen>
  );
}

function BigButton({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          padding: 18,
          borderRadius: 20,
          backgroundColor: pressed ? c.accentSoft : c.card,
        },
        cardShadow(c),
      ]}
      accessibilityRole="button"
    >
      <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} color={c.icon} size={22} />
      </View>
      <T v="h3">{label}</T>
    </Pressable>
  );
}
