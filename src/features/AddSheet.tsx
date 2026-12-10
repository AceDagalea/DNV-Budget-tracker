import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LineItem, ListKind, ReceiptDetails, monthKey, monthLabel, newId, partnerOn, parsePercent, recentItems } from '../lib/budget';
import { CATEGORIES, SUGGESTIONS, guessCategory, guessIvaRate, isBudgetName } from '../lib/categories';
import { centsToKeypad, formatEuro, keypadDisplay, parseAmount } from '../lib/money';
import { tr } from '../i18n';
import { recoversInputTax } from '../lib/tax/iva';
import { useBudget } from '../state/BudgetContext';
import { Icon } from '../ui/Icon';
import { MonthButton, YearMonthGrid } from '../ui/MonthGrid';
import { CategoryIcon, Chip, Pill, PrimaryButton, Seg, T, ToggleRow } from '../ui/kit';
import { useToast } from '../ui/Toast';
import { cardShadow, fonts, personColor, useTheme } from '../ui/theme';

/** `template` pre-fills a new item (name, category, business share, IVA) without editing an existing one. */
type OpenArgs = { kind?: ListKind; month?: string; item?: LineItem; template?: Partial<LineItem> };
const SheetContext = createContext<(args?: OpenArgs) => void>(() => {});
/** Open the Add sheet: blank for a new item, or filled in to edit one. */
export const useAddSheet = () => useContext(SheetContext);

const KIND_LABEL: Record<ListKind, string> = {
  oneOffs: 'Spending',
  expenses: 'Monthly bill',
  incomes: 'Income',
};
const KIND_HINT: Record<ListKind, string> = {
  oneOffs: 'This month only',
  expenses: 'Repeats every month',
  incomes: 'Monthly income, per person',
};

/** A light tap on supported phones. Never throws. */
function tap(kind: 'light' | 'success' | 'warning' = 'light') {
  if (Platform.OS === 'web') return;
  const p =
    kind === 'light'
      ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      : Haptics.notificationAsync(kind === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
  p.catch(() => {});
}

export function AddSheetProvider({ children }: { children: ReactNode }) {
  const [args, setArgs] = useState<OpenArgs | null>(null);
  const open = useCallback((a?: OpenArgs) => setArgs(a ?? {}), []);
  return (
    <SheetContext.Provider value={open}>
      {children}
      <Modal visible={!!args} transparent animationType="slide" onRequestClose={() => setArgs(null)}>
        {args && <Sheet args={args} onClose={() => setArgs(null)} />}
      </Modal>
    </SheetContext.Provider>
  );
}

function Sheet({ args, onClose }: { args: OpenArgs; onClose: () => void }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { data, currentMonth, saveItem, deleteItem, addMonth, replaceData, tax, prefs } = useBudget();
  // The month the item lives in now; `month` is where it will be saved, which can be changed in the sheet.
  const sourceMonth = args.month ?? currentMonth;
  const [month, setMonth] = useState(sourceMonth);
  const editing = args.item;
  const tpl = editing ?? args.template;
  const originalKind: ListKind = args.kind ?? 'oneOffs';

  const [kind, setKind] = useState<ListKind>(originalKind);
  const [amount, setAmount] = useState(editing ? centsToKeypad(editing.amount) : '');
  const [name, setName] = useState(tpl?.name ?? '');
  const [category, setCategory] = useState<string | undefined>(tpl?.category);
  const [paidFrom, setPaidFrom] = useState<string | undefined>(
    editing ? editing.paidFrom : originalKind === 'oneOffs' ? prefs.me : undefined,
  );
  const [business, setBusiness] = useState<number | null>(tpl?.deductiblePercent ?? null);
  const [customPct, setCustomPct] = useState(
    editing?.deductiblePercent && ![100, 50, 30].includes(editing.deductiblePercent) ? String(editing.deductiblePercent) : '',
  );
  const [ivaRate, setIvaRate] = useState<number | undefined>(tpl?.ivaRate);
  const [tracked, setTracked] = useState(!!tpl?.tracked);
  const [shake, setShake] = useState<string | null>(null);

  const record = data.months[month];
  const people = useMemo(() => {
    const names: string[] = [];
    (record?.incomes ?? []).forEach((i) => !names.includes(i.name) && names.push(i.name));
    return names;
  }, [record]);
  const budgetBill = kind === 'expenses' && tracked;
  const showBusiness = kind !== 'incomes' && !budgetBill && (!!tax.autonomoIncome || tax.incomeFrom === 'invoices' || !!editing?.deductiblePercent);
  const showIva = showBusiness && recoversInputTax(tax.ivaRegime ?? 'general');

  const suggestions = useMemo(() => {
    const recent = recentItems(data, kind, 6).map((i) => ({
      name: i.name,
      category: i.category ?? guessCategory(i.name),
      businessPercent: i.deductiblePercent,
      paidFrom: i.paidFrom,
    }));
    const extra = SUGGESTIONS[kind].filter((s) => !recent.some((r) => r.name.toLowerCase() === s.name.toLowerCase()));
    return [...recent, ...extra].slice(0, 6);
  }, [data, kind]);

  const press = (k: string) => {
    tap();
    setShake(null);
    if (k === 'back') return setAmount((a) => a.slice(0, -1));
    if (k === ',') return setAmount((a) => (a.includes(',') ? a : (a || '0') + ','));
    setAmount((a) => {
      const dec = a.split(',')[1];
      if ((dec && dec.length >= 2) || a.replace(',', '').length >= 8) return a;
      return a === '0' ? k : a + k;
    });
  };

  const fail = (msg: string) => {
    tap('warning');
    setShake(msg);
  };

  const save = () => {
    const cents = parseAmount(amount || '0');
    if (!cents || cents <= 0) return fail('Enter an amount');
    const finalName = name.trim();
    if (!finalName) return fail(kind === 'incomes' ? 'Add whose income it is' : 'Add what it was');
    let pct: number | undefined;
    if (kind !== 'incomes' && business !== null) {
      const p = business === -1 ? parsePercent(customPct) : business;
      if (p === null) return fail('Enter a business % from 1 to 100');
      pct = p;
    }
    const item: LineItem = {
      id: editing?.id ?? newId(),
      name: finalName,
      amount: cents,
      category: category ?? guessCategory(finalName),
    };
    if (kind !== 'incomes') {
      if (paidFrom && people.includes(paidFrom)) item.paidFrom = paidFrom;
      if (pct) item.deductiblePercent = pct;
      if (pct && showIva) item.ivaRate = ivaRate ?? guessIvaRate(finalName);
      else if (editing?.ivaRate !== undefined) item.ivaRate = editing.ivaRate;
      if (kind === 'oneOffs') item.date = dateIn(month, editing?.date, currentMonth);
      if (budgetBill) {
        item.tracked = true;
        delete item.deductiblePercent;
        delete item.ivaRate;
      }
      // A receipt keeps its lines, and stays in its budget while it stays in the same month.
      if (kind === 'oneOffs' && editing?.receipt) item.receipt = editing.receipt;
      if (kind === 'oneOffs' && editing?.budget && month === sourceMonth && originalKind === 'oneOffs') item.budget = editing.budget;
      // Money in or out of a sinking fund stays linked to it.
      if (kind === 'oneOffs' && originalKind === 'oneOffs' && editing?.fromFund) item.fromFund = editing.fromFund;
      if (kind === originalKind && editing?.fund) item.fund = editing.fund;
    }
    const before = data;
    if (editing && (kind !== originalKind || month !== sourceMonth)) deleteItem(sourceMonth, originalKind, editing.id);
    // A month with no data yet starts like the Budget tab does: with the nearest month's incomes and bills.
    if (!data.months[month]) addMonth(month, kind === 'incomes' ? 'empty' : 'copy');
    saveItem(month, kind, item);
    tap('success');
    onClose();
    const where = month !== currentMonth ? ' ' + tr('to {m}', { m: monthLabel(month) }) : '';
    toast(tr(editing ? 'Saved {name} · {x}' : 'Added {name} · {x}', { name: finalName, x: formatEuro(cents) }) + where, () => replaceData(before));
  };

  const remove = () => {
    if (!editing) return;
    const before = data;
    deleteItem(sourceMonth, originalKind, editing.id);
    onClose();
    toast(tr('Deleted {name}', { name: editing.name }), () => replaceData(before));
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(10,14,22,0.45)' }} onPress={onClose} accessibilityLabel={tr('Close')} />
      <View
        style={{
          backgroundColor: c.page,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          maxHeight: '94%',
          paddingBottom: insets.bottom + 8,
        }}
      >
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 10, gap: 12 }} keyboardShouldPersistTaps="handled">
          <View
            style={{
              width: 40,
              height: 5,
              borderRadius: 9,
              backgroundColor: c.line,
              alignSelf: 'center',
            }}
          />
          <Seg
            options={(['oneOffs', 'expenses', 'incomes'] as ListKind[]).map((k) => ({ key: k, label: tr(KIND_LABEL[k]) }))}
            value={kind}
            onChange={setKind}
          />
          <T v="sub" style={{ textAlign: 'center' }}>
            {tr(KIND_HINT[kind])}
            {month !== currentMonth ? ` · ${month}` : ''}
          </T>

          {kind === 'oneOffs' && !editing && (
            <Pressable
              onPress={() => {
                onClose();
                router.push('/receipt');
              }}
              style={({ pressed }) => [
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  padding: 12,
                  borderRadius: 16,
                  backgroundColor: pressed ? c.accentSoft : c.card,
                },
                cardShadow(c),
              ]}
              accessibilityRole="button"
              accessibilityLabel={tr('Scan a receipt')}
            >
              <Icon name="camera" color={c.icon} size={20} />
              <View style={{ flex: 1 }}>
                <T v="bold" style={{ fontSize: 14 }}>
                  {tr('Scan a receipt')}
                </T>
                <T v="sub" style={{ fontSize: 14 }}>
                  {tr('Fills in the shop, date, total and every line')}
                </T>
              </View>
              <Icon name="chevronRight" color={c.muted} size={16} />
            </Pressable>
          )}

          {editing?.receipt && editing.receipt.lines.length > 0 && <ReceiptLines receipt={editing.receipt} />}
          {editing && originalKind === 'oneOffs' && (editing.receipt || editing.budget) && (
            <PrimaryButton
              ghost
              label={tr('Edit the receipt and its items')}
              onPress={() => {
                onClose();
                router.push({ pathname: '/receipt', params: { edit: editing.id, month: sourceMonth } });
              }}
            />
          )}

          <View
            style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'baseline', gap: 4, paddingVertical: 4 }}
            accessible
            accessibilityLabel={`Amount ${amount || '0'} euros`}
          >
            <T style={{ fontFamily: fonts.displayBold, fontSize: 28, color: c.muted }} maxFontSizeMultiplier={1.2}>
              €
            </T>
            <T
              style={{
                fontFamily: fonts.number,
                fontSize: 52,
                letterSpacing: -2,
                color: shake === 'Enter an amount' ? c.danger : amount ? c.ink : c.muted,
              }}
              maxFontSizeMultiplier={1.2}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {keypadDisplay(amount)}
            </T>
          </View>
          {shake === 'Enter an amount' && (
            <T v="sub" color={c.danger} style={{ textAlign: 'center', marginTop: -8 }}>
              {tr('Enter an amount')}
            </T>
          )}

          <View style={{ gap: 6 }}>
            {[
              ['1', '2', '3'],
              ['4', '5', '6'],
              ['7', '8', '9'],
              [',', '0', 'back'],
            ].map((row) => (
              <View key={row[0]} style={{ flexDirection: 'row', gap: 6 }}>
                {row.map((k) => (
                  <Pressable
                    key={k}
                    onPress={() => press(k)}
                    style={({ pressed }) => [
                      {
                        flex: 1,
                        height: 52,
                        borderRadius: 14,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: pressed ? c.accentSoft : c.card,
                      },
                      cardShadow(c),
                      pressed && { transform: [{ scale: 0.97 }] },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={k === 'back' ? 'Delete digit' : k === ',' ? 'Decimal comma' : k}
                  >
                    {k === 'back' ? (
                      <Icon name="backspace" color={c.ink} size={22} />
                    ) : (
                      <T style={{ fontFamily: fonts.bodySemi, fontSize: 22 }} maxFontSizeMultiplier={1.2}>
                        {k}
                      </T>
                    )}
                  </Pressable>
                ))}
              </View>
            ))}
          </View>

          <View style={{ gap: 6 }}>
            <T v="label">{kind === 'incomes' ? 'Whose income' : 'What was it?'}</T>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={kind === 'incomes' ? 'Name, e.g. Ian' : 'e.g. Groceries'}
              placeholderTextColor={c.muted}
              style={[
                {
                  backgroundColor: c.card,
                  borderRadius: 12,
                  paddingHorizontal: 12,
                  paddingVertical: 11,
                  fontFamily: fonts.bodySemi,
                  fontSize: 16,
                  color: c.ink,
                },
                cardShadow(c),
              ]}
              accessibilityLabel={kind === 'incomes' ? 'Whose income' : 'What was it'}
            />
            {kind !== 'incomes' && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {suggestions.map((s) => (
                  <Pill
                    key={s.name}
                    label={s.name}
                    muted
                    onPress={() => {
                      setName(s.name);
                      setCategory(s.category);
                      if (kind === 'expenses' && !editing && isBudgetName(s.name)) setTracked(true);
                      if ('paidFrom' in s && s.paidFrom) setPaidFrom(s.paidFrom as string);
                      if (s.businessPercent) {
                        setBusiness([100, 50, 30].includes(s.businessPercent) ? s.businessPercent : -1);
                        if (![100, 50, 30].includes(s.businessPercent)) setCustomPct(String(s.businessPercent));
                      }
                    }}
                  />
                ))}
              </View>
            )}
            {kind === 'incomes' && people.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {people.map((p) => (
                  <Pill key={p} label={p} muted onPress={() => setName(p)} />
                ))}
              </View>
            )}
          </View>

          {kind !== 'incomes' && (
            <>
              <View style={{ gap: 6 }}>
                <T v="label">{tr('Category')}</T>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
                  {CATEGORIES.map((cat) => {
                    const on = (category ?? (name ? guessCategory(name) : undefined)) === cat.id;
                    return (
                      <Pressable
                        key={cat.id}
                        onPress={() => setCategory(cat.id)}
                        style={{
                          alignItems: 'center',
                          gap: 4,
                          opacity: on ? 1 : 0.55,
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        accessibilityLabel={tr(cat.label)}
                      >
                        <View
                          style={{
                            borderRadius: 16,
                            borderWidth: 2,
                            borderColor: on ? cat.color : 'transparent',
                          }}
                        >
                          <CategoryIcon id={cat.id} size={42} />
                        </View>
                        <T v="bold" style={{ fontSize: 14 }} color={on ? c.ink : c.muted}>
                          {tr(cat.label)}
                        </T>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>

              {people.length > 0 && partnerOn(prefs, record) && (
                <View style={{ gap: 6 }}>
                  <T v="label">{tr('Paid by')}</T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    <Pill label={tr('Shared')} on={!paidFrom} onPress={() => setPaidFrom(undefined)} />
                    {people.map((p, i) => (
                      <Pill key={p} label={p} on={paidFrom === p} color={personColor(c, i).solid} onPress={() => setPaidFrom(p)} />
                    ))}
                  </View>
                  {!paidFrom && people.length > 1 && (
                    <T v="sub">Shared costs are split {prefs.split === 'equal' ? 'equally' : 'in proportion to each income'}.</T>
                  )}
                </View>
              )}

              {kind === 'expenses' && (
                <ToggleRow
                  card
                  title={tr('Track with receipts')}
                  sub={tr('The amount is your budget for the month. Add receipts to it and see what’s left.')}
                  value={tracked}
                  onChange={setTracked}
                />
              )}

              {showBusiness && (
                <>
                  <ToggleRow card
                    title={tr('Business expense')}
                    sub={`Counts towards ${tax.autonomoIncome ?? 'your'}'s Modelo 130`}
                    value={business !== null}
                    onChange={(v) => {
                      setBusiness(v ? 100 : null);
                      if (v && ivaRate === undefined) setIvaRate(guessIvaRate(name));
                    }}
                  />
                  {business !== null && showIva && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                      <T v="sub" style={{ marginRight: 2 }}>
                        {tr('IVA on the receipt')}
                      </T>
                      {[21, 10, 4, 0].map((r) => (
                        <Pill key={r} label={`${r}%`} on={(ivaRate ?? guessIvaRate(name)) === r} onPress={() => setIvaRate(r)} />
                      ))}
                    </View>
                  )}
                  {business !== null && (
                    <View
                      style={{
                        flexDirection: 'row',
                        flexWrap: 'wrap',
                        gap: 6,
                        alignItems: 'center',
                      }}
                    >
                      {[100, 50, 30].map((p) => (
                        <Pill key={p} label={`${p}%`} on={business === p} onPress={() => setBusiness(p)} />
                      ))}
                      <Pill label={tr('Custom')} on={business === -1} onPress={() => setBusiness(-1)} />
                      {business === -1 && (
                        <TextInput
                          value={customPct}
                          onChangeText={setCustomPct}
                          keyboardType="decimal-pad"
                          placeholder="%"
                          placeholderTextColor={c.muted}
                          style={{
                            width: 70,
                            backgroundColor: c.card,
                            borderRadius: 10,
                            paddingHorizontal: 10,
                            paddingVertical: 7,
                            fontFamily: fonts.bodyBold,
                            color: c.ink,
                          }}
                          accessibilityLabel={tr('Custom business percentage')}
                        />
                      )}
                    </View>
                  )}
                </>
              )}
            </>
          )}

          {shake && shake !== 'Enter an amount' && (
            <T v="bold" color={c.danger} style={{ textAlign: 'center' }}>
              {shake}
            </T>
          )}
          <MonthPicker month={month} currentMonth={currentMonth} onChange={setMonth} />
          <PrimaryButton label={tr('Save')} onPress={save} />
          {editing ? (
            <Pressable onPress={remove} style={{ padding: 10, alignItems: 'center' }} accessibilityRole="button">
              <T v="bold" color={c.danger}>
                {tr('Delete')}
              </T>
            </Pressable>
          ) : (
            <PrimaryButton ghost label={tr('Cancel')} onPress={onClose} />
          )}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

/** The lines of a scanned receipt, folded away until tapped. */
function ReceiptLines({ receipt }: { receipt: ReceiptDetails }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={[{ backgroundColor: c.card, borderRadius: 16, paddingHorizontal: 12 }, cardShadow(c)]}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Icon name="receipt" color={c.icon} size={18} />
        <T v="bold" style={{ flex: 1, fontSize: 14 }}>
          {receipt.shop ? `${receipt.shop} receipt` : 'Receipt'} · {receipt.lines.length} lines
        </T>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} color={c.muted} size={16} />
      </Pressable>
      {open &&
        receipt.lines.map((l, i) => (
          <View key={i} style={{ flexDirection: 'row', paddingVertical: 6, borderTopWidth: 1, borderTopColor: c.line }}>
            <T style={{ flex: 1, fontSize: 16 }}>{l.name}</T>
            <T v="amount" style={{ fontSize: 16 }} color={l.amount < 0 ? c.save : c.ink}>
              {formatEuro(l.amount)}
            </T>
          </View>
        ))}
    </View>
  );
}

/** Pick which month the item goes into: tap to open the whole year, then tap a month. */
function MonthPicker({ month, currentMonth, onChange }: { month: string; currentMonth: string; onChange: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <T v="label">{tr('Month')}</T>
      <MonthButton month={month} onPress={() => setOpen((o) => !o)} />
      {open && (
        <YearMonthGrid
          selected={month}
          currentMonth={currentMonth}
          onPick={(m) => {
            onChange(m);
            setOpen(false);
          }}
        />
      )}
    </View>
  );
}

/** Date for spending saved in `month`: keep its own date if it's already in that month, today for this month, else the 1st. */
export function dateIn(month: string, existing: string | undefined, currentMonth: string, today = new Date()): string {
  if (existing?.startsWith(month)) return existing;
  if (month === currentMonth) {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`;
  }
  return `${month}-01`;
}

export const todayKey = () => monthKey(new Date());
