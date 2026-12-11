import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, TextInput, View } from 'react-native';

import { LineItem, budgetProgress, monthKey, newId } from '../lib/budget';
import { CATEGORIES } from '../lib/categories';
import { formatEuro, parseSignedAmount } from '../lib/money';
import { isPremium } from '../lib/premium';
import { ReceiptField, ScannedReceipt, linesTotal } from '../lib/receipts/receipt';
import { ScanError } from '../lib/scan/common';
import { NEEDS_TEST_BUILD, ocrAvailable } from '../lib/scan/onDevice';
import { ScannerConfig, effectiveMode, loadScannerConfig, scanReceipt } from '../lib/scan/scanner';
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
  | { at: 'review'; uri?: string; sample?: boolean };

/** A line being edited. qty and kg ride along from the scan, for price comparison. */
type EditLine = { key: string; name: string; amount: string; unsure?: boolean; qty?: number; kg?: number };

const CHECK = 'Not sure this was read right. Check it against the receipt.';

const toInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
const today = () => new Date().toISOString().slice(0, 10);

/** A receipt line price as typed: "4,35", or "-1,50" for a discount. */
const lineCents = parseSignedAmount;

/**
 * Add a receipt: scan a photo or type it in, check it, and save it as spending, inside a budget
 * (a bill tracked with receipts, like Groceries) when there is one. Also edits a saved receipt.
 * Params: month + budget (the tracked bill's id) to add to a budget, manual=1 to type it in,
 * edit=<id> (with month) to change a saved receipt.
 */
export default function ReceiptScreen() {
  const { c } = useTheme();
  const toast = useToast();
  const params = useLocalSearchParams<{ month?: string; budget?: string; manual?: string; edit?: string }>();
  const { data, currentMonth, prefs, saveItem, deleteItem, replaceData } = useBudget();
  const [config, setConfig] = useState<ScannerConfig | null>(null);
  const mode = config ? effectiveMode(config, isPremium(prefs)) : null;
  const noOcr = mode === 'free' && !ocrAvailable();

  const fromMonth = params.month ?? currentMonth;
  // Looked up once: the receipt being edited, and the budget it was opened from.
  const [editing] = useState<LineItem | undefined>(() =>
    params.edit ? data.months[fromMonth]?.oneOffs.find((o) => o.id === params.edit) : undefined,
  );
  const [openedBill] = useState(() => data.months[fromMonth]?.expenses.find((e) => e.id === params.budget && e.tracked));
  const typing = !!editing || params.manual === '1';
  const [step, setStep] = useState<Step>(typing ? { at: 'review' } : { at: 'start' });

  // Review fields
  const [name, setName] = useState(editing?.name ?? openedBill?.name ?? tr('Groceries'));
  const [shop, setShop] = useState(editing?.receipt?.shop ?? '');
  const [date, setDate] = useState(editing?.date ?? (fromMonth === currentMonth ? today() : `${fromMonth}-01`));
  const [total, setTotal] = useState<number | null>(editing?.amount ?? null);
  const [lines, setLines] = useState<EditLine[]>(
    (editing?.receipt?.lines ?? []).map((l, i) => ({
      key: String(i),
      name: l.name,
      amount: (l.amount < 0 ? '-' : '') + toInput(Math.abs(l.amount)),
      qty: l.qty,
      kg: l.kg,
    })),
  );
  const [category, setCategory] = useState(editing?.category ?? openedBill?.category ?? 'food');
  const [paidFrom, setPaidFrom] = useState<string | undefined>(editing ? editing.paidFrom : prefs.me);
  /** The budget this receipt counts against: a tracked bill's id in the receipt's month, or none. */
  const [budgetId, setBudgetId] = useState<string | undefined>(() => {
    if (editing) return editing.budget;
    if (openedBill) return openedBill.id;
    // Scanning from the Add button: a food receipt goes into the food budget when there is one.
    const tracked = data.months[fromMonth]?.expenses.filter((e) => e.tracked) ?? [];
    return (tracked.find((e) => (e.category ?? 'food') === 'food') ?? tracked[0])?.id;
  });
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

  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const targetMonth = validDate ? date.slice(0, 7) : fromMonth;
  const targetRecord = data.months[targetMonth];
  const budgets = (targetRecord?.expenses ?? []).filter((e) => e.tracked);
  // The same budget in another month has another id: follow it by name when the date moves.
  const budget = budgets.find((b) => b.id === budgetId) ?? (budgetId ? budgets.find((b) => b.name === nameOfBill(data, budgetId)) : undefined);

  const linesSum = linesTotal(lines.map((l) => ({ amount: lineCents(l.amount) ?? 0 })));
  const mismatch = total !== null && lines.length > 0 && linesSum !== total;
  // Once the lines add up, they no longer need a check.
  const toCheck = unsure.filter((f) => f !== 'lines' || mismatch);

  const fill = (r: ScannedReceipt) => {
    setShop(r.shop);
    const base = openedBill?.name ?? tr('Groceries');
    setName(r.shop ? `${base} · ${r.shop}` : base);
    setDate(r.date ?? today());
    setTotal(r.total);
    setLines(
      r.lines.map((l, i) => ({
        key: String(i),
        name: l.name,
        amount: (l.amount < 0 ? '-' : '') + toInput(Math.abs(l.amount)),
        unsure: l.unsure,
        qty: l.qty,
        kg: l.kg,
      })),
    );
    setUnsure(r.unsure ?? []);
  };

  const pick = async (source: 'camera' | 'library') => {
    if (!config) return;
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
      setStep({ at: 'review', uri, sample: !uri });
    } catch (e) {
      const message = e instanceof ScanError ? e.message : 'Something went wrong reading the receipt. Try again.';
      setStep({ at: 'error', message, uri });
    }
  };

  const save = () => {
    setProblem(null);
    const paid = total ?? (linesSum > 0 ? linesSum : null);
    if (!paid || paid <= 0) return setProblem(tr('Enter the total paid'));
    if (!validDate) return setProblem(tr('Enter the date as YYYY-MM-DD'));
    // Typed in with only the shop filled: name it like a scanned one, "Groceries · Dia".
    const base = name.trim() || budget?.name || tr('Groceries');
    const finalName = !editing && shop.trim() && !base.includes('·') && base === (openedBill?.name ?? tr('Groceries')) ? `${base} · ${shop.trim()}` : base;
    const receiptLines = lines
      .map((l) => {
        const cents = lineCents(l.amount);
        if (cents === null || !l.name.trim()) return null;
        const line: { name: string; amount: number; qty?: number; kg?: number } = { name: l.name.trim(), amount: cents };
        if (l.qty) line.qty = l.qty;
        if (l.kg) line.kg = l.kg;
        return line;
      })
      .filter((l) => l !== null);
    const item: LineItem = {
      // Keep what else was set on an edited receipt (business share, IVA), then overwrite what's on this screen.
      ...(editing ?? {}),
      id: editing?.id ?? newId(),
      name: finalName,
      amount: paid,
      category,
      date,
      receipt: { shop: shop.trim() || undefined, lines: receiptLines },
    };
    delete item.paidFrom;
    delete item.budget;
    if (paidFrom && people.includes(paidFrom)) item.paidFrom = paidFrom;
    if (budget) item.budget = budget.id;
    if (!item.receipt?.shop && !receiptLines.length) delete item.receipt;
    const [y, m, d] = date.split('-').map(Number);
    const month = monthKey(new Date(y, m - 1, d));
    const before = data;
    if (editing && month !== fromMonth) deleteItem(fromMonth, 'oneOffs', editing.id);
    saveItem(month, 'oneOffs', item);
    router.back();
    const where = budget && !finalName.startsWith(budget.name) ? ` · ${budget.name}` : '';
    toast(tr(editing ? 'Saved {name} · {x}' : 'Added {name} · {x}', { name: finalName, x: formatEuro(paid) }) + where, () => replaceData(before));
  };

  const remove = () => {
    if (!editing) return;
    const before = data;
    deleteItem(fromMonth, 'oneOffs', editing.id);
    router.back();
    toast(tr('Deleted {name}', { name: editing.name }), () => replaceData(before));
  };

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <IconButton icon="chevronLeft" label={tr('Back')} onPress={() => router.back()} />
      <T v="title" style={{ flex: 1 }}>
        {tr(editing ? 'Edit receipt' : typing ? 'New receipt' : 'Scan receipt')}
      </T>
      {mode && !typing && <Chip label={mode === 'free' ? 'Free' : mode === 'sample' ? 'Practice' : 'AI reading'} color={taxText(c)} bg={c.taxSoft} />}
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
                  {openedBill ? tr('Add a receipt to {name}', { name: openedBill.name }) : tr('Add groceries from a photo')}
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
            <OutlineButton label={tr('Type it in instead')} onPress={() => setStep({ at: 'review' })} />
          </>
        )}
      </Screen>
    );
  }

  return (
    <Screen>
      {header}
      {step.sample && (
        <Chip label={tr('Sample receipt: not read from your photo')} color={taxText(c)} bg={c.taxSoft} />
      )}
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
        <Field label={tr('Shop')}>
          <TextField
            value={shop}
            onChangeText={(t) => {
              setShop(t);
              sure('shop');
            }}
            label={tr('Shop')}
            placeholder={tr('e.g. Mercadona')}
          />
        </Field>
        <Field label={tr('Name')} help={unsure.includes('shop') ? tr('The shop name is a guess. Check it.') : undefined}>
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
            <Field label={tr(unsure.includes('total') ? 'Total · check' : 'Total')}>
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
            <Field label={tr(unsure.includes('date') ? 'Date · check' : 'Date')}>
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

      {budgets.length > 0 && (
        <Card style={{ gap: 10 }}>
          <T v="label">{tr('Counts against')}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {budgets.map((b) => (
              <Pill key={b.id} label={b.name} on={budget?.id === b.id} onPress={() => setBudgetId(b.id)} />
            ))}
            <Pill label={tr('No budget')} on={!budget} onPress={() => setBudgetId(undefined)} />
          </View>
          {budget && targetRecord && <BudgetPreview record={targetRecord} bill={budget} editing={editing} amount={total ?? linesSum} />}
        </Card>
      )}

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
            {tr(typing ? 'Items (optional)' : 'Receipt lines')}
          </T>
          <Pressable
            onPress={() => setLines((ls) => [...ls, { key: newId(), name: '', amount: '' }])}
            accessibilityRole="button"
            style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 4 }}
          >
            <T v="bold" color={c.accent} style={{ fontSize: 16 }}>
              {tr('+ Add item')}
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
              style={{ flex: 1, minWidth: 0, minHeight: 48, paddingVertical: 10, fontFamily: fonts.bodySemi, fontSize: 16, color: c.ink }}
              accessibilityLabel={tr('Item {n} name', { n: i + 1 })}
            />
            <TextInput
              value={l.amount}
              onChangeText={(t) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, amount: t, unsure: false } : x)))}
              placeholder="0,00"
              placeholderTextColor={c.muted}
              keyboardType="numbers-and-punctuation"
              style={{
                width: 84,
                minHeight: 48,
                textAlign: 'right',
                paddingVertical: 10,
                fontFamily: fonts.bodyBold,
                fontSize: 16,
                color: l.amount.trim().startsWith('-') ? c.save : c.ink,
                fontVariant: ['tabular-nums'],
              }}
              accessibilityLabel={tr('Item {n} price', { n: i + 1 })}
            />
            <Pressable
              onPress={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
              style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
              accessibilityRole="button"
              accessibilityLabel={tr('Remove item {n}', { n: i + 1 })}
            >
              <Icon name="close" color={c.muted} size={18} />
            </Pressable>
          </View>
        ))}
        {lines.length === 0 && (
          <T v="sub" style={{ paddingBottom: 8 }}>
            {tr(typing ? 'Add what you bought to see it later under the receipt. The total is enough on its own.' : 'No lines were read. The total is still saved.')}
          </T>
        )}
      </Card>

      {problem && (
        <T v="bold" color={c.danger} style={{ textAlign: 'center' }}>
          {problem}
        </T>
      )}
      <PrimaryButton
        label={
          budget
            ? tr('Save {x} to {name}', { x: formatEuro(total ?? linesSum), name: budget.name })
            : tr('Save {x} as spending', { x: formatEuro(total ?? linesSum) })
        }
        onPress={save}
      />
      {!typing && <PrimaryButton ghost label={tr('Scan another')} onPress={() => setStep({ at: 'start' })} />}
      {editing && (
        <Pressable onPress={remove} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button">
          <T v="bold" color={c.danger}>
            {tr('Delete this receipt')}
          </T>
        </Pressable>
      )}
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

/** Name of a bill by id, in any month: to follow a budget when the receipt's date moves to another month. */
function nameOfBill(data: { months: Record<string, { expenses: LineItem[] }> }, id: string): string | undefined {
  for (const m of Object.values(data.months)) {
    const b = m.expenses.find((e) => e.id === id);
    if (b) return b.name;
  }
  return undefined;
}

/** "167,55 € left → 144,15 € left" for the budget this receipt goes into. */
function BudgetPreview({ record, bill, editing, amount }: { record: Parameters<typeof budgetProgress>[0]; bill: LineItem; editing?: LineItem; amount: number }) {
  const { c } = useTheme();
  const p = budgetProgress(record, bill);
  // An edited receipt that's already in this budget is in `spent`: take it out before adding the new amount.
  const already = editing && p.receipts.some((r) => r.id === editing.id) ? editing.amount : 0;
  const now = p.left + already;
  const after = now - amount;
  const text = (x: number) => (x < 0 ? tr('{x} over', { x: formatEuro(-x) }) : tr('{x} left', { x: formatEuro(x) }));
  return (
    <View style={{ backgroundColor: c.selectedBg, borderRadius: 14, padding: 12 }}>
      <T v="bold">{tr('{name} budget', { name: bill.name })}</T>
      <T v="body" color={after < 0 ? c.danger : c.ink}>
        {text(now)} → {text(after)}
      </T>
    </View>
  );
}
