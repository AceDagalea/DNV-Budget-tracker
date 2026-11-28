import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { router } from 'expo-router';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LineItem, ListKind, ReceiptDetails, monthKey, monthLabel, newId, parsePercent, recentItems, shiftMonth } from '../lib/budget';
import { CATEGORIES, SUGGESTIONS, guessCategory } from '../lib/categories';
import { formatEuro, parseAmount } from '../lib/money';
import { isPremium } from '../lib/premium';
import { useBudget } from '../state/BudgetContext';
import { Icon } from '../ui/Icon';
import { CategoryIcon, Chip, Pill, PrimaryButton, Seg, T, ToggleRow } from '../ui/kit';
import { useToast } from '../ui/Toast';
import { cardShadow, fonts, personColor, useTheme } from '../ui/theme';

type OpenArgs = { kind?: ListKind; month?: string; item?: LineItem };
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

function centsToKeypad(cents: number): string {
  const s = (cents / 100).toFixed(2).replace('.', ',');
  return s.endsWith(',00') ? s.slice(0, -3) : s.replace(/(,\d)0$/, '$1');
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
  const originalKind: ListKind = args.kind ?? 'oneOffs';

  const [kind, setKind] = useState<ListKind>(originalKind);
  const [amount, setAmount] = useState(editing ? centsToKeypad(editing.amount) : '');
  const [name, setName] = useState(editing?.name ?? '');
  const [category, setCategory] = useState<string | undefined>(editing?.category);
  const [paidFrom, setPaidFrom] = useState<string | undefined>(
    editing ? editing.paidFrom : originalKind === 'oneOffs' ? prefs.me : undefined,
  );
  const [business, setBusiness] = useState<number | null>(editing?.deductiblePercent ?? null);
  const [customPct, setCustomPct] = useState(
    editing?.deductiblePercent && ![100, 50, 30].includes(editing.deductiblePercent) ? String(editing.deductiblePercent) : '',
  );
  const [shake, setShake] = useState<string | null>(null);

  const record = data.months[month];
  const people = useMemo(() => {
    const names: string[] = [];
    (record?.incomes ?? []).forEach((i) => !names.includes(i.name) && names.push(i.name));
    return names;
  }, [record]);
  const showBusiness = kind !== 'incomes' && (!!tax.autonomoIncome || !!editing?.deductiblePercent);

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
    setShake(null);
    if (k === 'back') return setAmount((a) => a.slice(0, -1));
    if (k === ',') return setAmount((a) => (a.includes(',') ? a : (a || '0') + ','));
    setAmount((a) => {
      const dec = a.split(',')[1];
      if ((dec && dec.length >= 2) || a.replace(',', '').length >= 8) return a;
      return a === '0' ? k : a + k;
    });
  };

  const save = () => {
    const cents = parseAmount(amount || '0');
    if (!cents || cents <= 0) return setShake('Enter an amount');
    const finalName = name.trim();
    if (!finalName) return setShake(kind === 'incomes' ? 'Add whose income it is' : 'Add what it was');
    let pct: number | undefined;
    if (kind !== 'incomes' && business !== null) {
      const p = business === -1 ? parsePercent(customPct) : business;
      if (p === null) return setShake('Enter a business % from 1 to 100');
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
      if (kind === 'oneOffs') item.date = dateIn(month, editing?.date, currentMonth);
    }
    const before = data;
    if (editing && (kind !== originalKind || month !== sourceMonth)) deleteItem(sourceMonth, originalKind, editing.id);
    // A month with no data yet starts like the Budget tab does: with the nearest month's incomes and bills.
    if (!data.months[month]) addMonth(month, kind === 'incomes' ? 'empty' : 'copy');
    saveItem(month, kind, item);
    onClose();
    const where = month !== currentMonth ? ` to ${monthLabel(month)}` : '';
    toast(`${editing ? 'Saved' : 'Added'} ${finalName} · ${formatEuro(cents)}${where}`, () => replaceData(before));
  };

  const remove = () => {
    if (!editing) return;
    const before = data;
    deleteItem(sourceMonth, originalKind, editing.id);
    onClose();
    toast(`Deleted ${editing.name}`, () => replaceData(before));
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(10,14,22,0.45)' }} onPress={onClose} accessibilityLabel="Close" />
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
            options={(['oneOffs', 'expenses', 'incomes'] as ListKind[]).map((k) => ({ key: k, label: KIND_LABEL[k] }))}
            value={kind}
            onChange={setKind}
          />
          <T v="sub" style={{ textAlign: 'center' }}>
            {KIND_HINT[kind]}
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
              accessibilityLabel="Scan a receipt"
            >
              <Icon name="camera" color={c.accent} size={20} />
              <View style={{ flex: 1 }}>
                <T v="bold" style={{ fontSize: 14 }}>
                  Scan a receipt
                </T>
                <T v="sub" style={{ fontSize: 12 }}>
                  Fills in the shop, date, total and every line
                </T>
              </View>
              {!isPremium(prefs) && <Chip label="Premium" color={c.tax} bg={c.taxSoft} />}
              <Icon name="chevronRight" color={c.muted} size={16} />
            </Pressable>
          )}

          {editing?.receipt && editing.receipt.lines.length > 0 && <ReceiptLines receipt={editing.receipt} />}

          <T
            style={{
              fontFamily: fonts.display,
              fontSize: 52,
              letterSpacing: -1.5,
              textAlign: 'center',
              color: shake === 'Enter an amount' ? c.tax : c.ink,
              fontVariant: ['tabular-nums'],
            }}
            accessibilityLabel={`Amount ${amount || '0'} euros`}
          >
            <T
              style={{
                fontFamily: fonts.display,
                fontSize: 26,
                color: c.muted,
              }}
            >
              €
            </T>
            {amount || '0'}
          </T>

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
                        paddingVertical: 11,
                        borderRadius: 14,
                        alignItems: 'center',
                        backgroundColor: pressed ? c.accentSoft : c.card,
                      },
                      cardShadow(c),
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={k === 'back' ? 'Delete digit' : k === ',' ? 'Decimal comma' : k}
                  >
                    {k === 'back' ? (
                      <Icon name="backspace" color={c.ink} size={22} />
                    ) : (
                      <T style={{ fontFamily: fonts.displayBold, fontSize: 21 }}>{k}</T>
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
                  fontSize: 15,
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
                <T v="label">Category</T>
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
                        accessibilityLabel={cat.label}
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
                        <T v="bold" style={{ fontSize: 11 }} color={on ? c.ink : c.muted}>
                          {cat.label}
                        </T>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>

              {people.length > 0 && (
                <View style={{ gap: 6 }}>
                  <T v="label">Paid by</T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    <Pill label="Shared" on={!paidFrom} onPress={() => setPaidFrom(undefined)} />
                    {people.map((p, i) => (
                      <Pill key={p} label={p} on={paidFrom === p} color={personColor(c, i).solid} onPress={() => setPaidFrom(p)} />
                    ))}
                  </View>
                  {!paidFrom && people.length > 1 && (
                    <T v="sub">Shared costs are split {prefs.split === 'equal' ? 'equally' : 'in proportion to each income'}.</T>
                  )}
                </View>
              )}

              {showBusiness && (
                <>
                  <ToggleRow
                    title="Business expense"
                    sub={`Counts towards ${tax.autonomoIncome ?? 'your'}'s Modelo 130`}
                    value={business !== null}
                    onChange={(v) => setBusiness(v ? 100 : null)}
                  />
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
                      <Pill label="Custom" on={business === -1} onPress={() => setBusiness(-1)} />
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
                          accessibilityLabel="Custom business percentage"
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
          <PrimaryButton label="Save" onPress={save} />
          {editing ? (
            <Pressable onPress={remove} style={{ padding: 10, alignItems: 'center' }} accessibilityRole="button">
              <T v="bold" color={c.danger}>
                Delete
              </T>
            </Pressable>
          ) : (
            <PrimaryButton ghost label="Cancel" onPress={onClose} />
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
        <Icon name="receipt" color={c.accent} size={18} />
        <T v="bold" style={{ flex: 1, fontSize: 14 }}>
          {receipt.shop ? `${receipt.shop} receipt` : 'Receipt'} · {receipt.lines.length} lines
        </T>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} color={c.muted} size={16} />
      </Pressable>
      {open &&
        receipt.lines.map((l, i) => (
          <View key={i} style={{ flexDirection: 'row', paddingVertical: 6, borderTopWidth: 1, borderTopColor: c.line }}>
            <T style={{ flex: 1, fontSize: 13 }}>{l.name}</T>
            <T v="amount" style={{ fontSize: 13 }} color={l.amount < 0 ? c.save : c.ink}>
              {formatEuro(l.amount)}
            </T>
          </View>
        ))}
    </View>
  );
}

/** Pick which month the item goes into: arrows for a month at a time, or jump back to this month. */
function MonthPicker({ month, currentMonth, onChange }: { month: string; currentMonth: string; onChange: (m: string) => void }) {
  const { c } = useTheme();
  const atNow = month >= currentMonth;
  return (
    <View style={{ gap: 8 }}>
      <T v="label">Month</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={[{ flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: c.card, borderRadius: 14 }, cardShadow(c)]}>
          <Pressable
            onPress={() => onChange(shiftMonth(month, -1))}
            hitSlop={6}
            style={{ padding: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
          >
            <Icon name="chevronLeft" color={c.ink} size={18} />
          </Pressable>
          <T v="bold" style={{ flex: 1, textAlign: 'center' }} accessibilityLabel={`Month: ${monthLabel(month)}`}>
            {monthLabel(month)}
          </T>
          <Pressable
            onPress={() => onChange(shiftMonth(month, 1))}
            disabled={atNow}
            hitSlop={6}
            style={{ padding: 12, opacity: atNow ? 0.3 : 1 }}
            accessibilityRole="button"
            accessibilityLabel="Next month"
          >
            <Icon name="chevronRight" color={c.ink} size={18} />
          </Pressable>
        </View>
        {month !== currentMonth && <Pill label="This month" onPress={() => onChange(currentMonth)} />}
      </View>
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
