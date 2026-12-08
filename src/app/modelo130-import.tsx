import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';

import { formatEuro, parseSignedAmount } from '../lib/money';
import { isPremium } from '../lib/premium';
import { ScanError } from '../lib/scan/common';
import { NEEDS_TEST_BUILD, devMark, ocrAvailable } from '../lib/scan/onDevice';
import { Picked, ScannerConfig, effectiveMode, isAiMode, loadScannerConfig, scanModelo130 } from '../lib/scan/scanner';
import { useAiConsent } from '../features/AiConsent';
import { SUPPORTED_YEAR } from '../lib/tax/modelo130';
import { BOX_LABELS, BoxId, MODELO130_BOXES, checkBoxes, filedFromBoxes } from '../lib/tax/modelo130Scan';
import { useBudget } from '../state/BudgetContext';
import { Icon } from '../ui/Icon';
import { Choice } from '../ui/fields';
import { Card, Chip, IconButton, OutlineButton, PrimaryButton, Screen, T, softBox } from '../ui/kit';
import { useToast } from '../ui/Toast';
import { cardShadow, fonts, taxText, useTheme } from '../ui/theme';
import { tr } from '../i18n';

type Step = { at: 'start' } | { at: 'scanning' } | { at: 'error'; message: string } | { at: 'review' };

const toInput = (cents: number) => (cents < 0 ? '-' : '') + (Math.abs(cents) / 100).toFixed(2).replace('.', ',');
/** Boxes that matter most, shown first and highlighted. */
const KEY_BOXES: BoxId[] = ['01', '02', '06', '07', '15', '19'];

/**
 * Bring in a Modelo 130 that was already filed: read it from a PDF or photo, check the boxes,
 * and save them as that quarter's filed figures. Its cumulative income and expenses (boxes 01, 02)
 * then stand in for the months before the household started using the app.
 */
export default function Modelo130Import() {
  const { c } = useTheme();
  const toast = useToast();
  const { prefs, tax, setTax } = useBudget();
  const [config, setConfig] = useState<ScannerConfig | null>(null);
  const mode = config ? effectiveMode(config, isPremium(prefs)) : null;
  const noOcr = mode === 'free' && !ocrAvailable();
  const [step, setStep] = useState<Step>({ at: 'start' });
  const consent = useAiConsent();

  const [year, setYear] = useState(0);
  const [quarter, setQuarter] = useState<'1' | '2' | '3' | undefined>(undefined);
  const [complementaria, setComplementaria] = useState(false);
  const [boxes, setBoxes] = useState<Record<BoxId, string>>({} as Record<BoxId, string>);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    loadScannerConfig().then(setConfig);
  }, []);

  const parsed = Object.fromEntries(MODELO130_BOXES.map((b) => [b, parseSignedAmount(boxes[b] ?? '') ?? 0])) as Record<BoxId, number>;
  const checks = step.at === 'review' ? checkBoxes(parsed) : [];

  /** `get` returns the file, null for the sample form, or 'cancel'. */
  const run = async (get: () => Promise<Picked | null | 'cancel'>) => {
    if (!config || !mode) return;
    // AI reading sends the form to Anthropic: ask first (once per device).
    if (isAiMode(mode) && !(await consent.ensure())) return;
    let file: Picked | null | 'cancel';
    try {
      file = await get();
    } catch (e) {
      return setStep({ at: 'error', message: e instanceof ScanError ? e.message : 'That file could not be opened.' });
    }
    if (file === 'cancel') return;
    // Stage markers in the Expo terminal (dev only), to see how far an import gets if the app closes.
    setStep({ at: 'scanning' });
    try {
      await devMark(file ? `picked ${file.pdf ? 'PDF' : 'image'} (${file.uri.split(':')[0]})` : 'sample form');
      const form = await scanModelo130(file, mode, config);
      await devMark(`read ok: ${form.year} Q${form.quarter ?? '?'}`);
      setYear(form.year);
      setQuarter(form.quarter && form.quarter < 4 ? (String(form.quarter) as '1' | '2' | '3') : undefined);
      setComplementaria(form.complementaria);
      setBoxes(Object.fromEntries(MODELO130_BOXES.map((b) => [b, toInput(form.boxes[b])])) as Record<BoxId, string>);
      setProblem(form.quarter === 4 ? 'This is a Q4 form. Only Q1 to Q3 can be imported, because Q4 is what the app works out.' : null);
      setStep({ at: 'review' });
    } catch (e) {
      setStep({ at: 'error', message: e instanceof ScanError ? e.message : 'Something went wrong reading the form. Try again.' });
    }
  };

  const pickPdf = () =>
    run(async () => {
      await devMark('opening the file picker');
      const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
      await devMark(res.canceled ? 'picker cancelled' : `picker returned ${res.assets[0]?.size ?? '?'} bytes`);
      if (res.canceled) return 'cancel' as const;
      const a = res.assets[0];
      const pdf = a.mimeType === 'application/pdf' || a.name.toLowerCase().endsWith('.pdf');
      if (!pdf && noOcr) throw new ScanError(NEEDS_TEST_BUILD, 'unreadable');
      return { uri: a.uri, pdf, width: 4000 };
    });
  const pickPhoto = (source: 'camera' | 'library') =>
    run(async () => {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) throw new ScanError('Camera access is off. Turn it on in your phone settings, or choose a file instead.', 'auth');
      }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: 'images', quality: 0.9 };
      const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (res.canceled) return 'cancel' as const;
      return { uri: res.assets[0].uri, pdf: false, width: res.assets[0].width };
    });

  const save = () => {
    setProblem(null);
    if (!quarter) return setProblem('Choose which quarter this form is for.');
    if (year && year !== SUPPORTED_YEAR) return setProblem(`This form is for ${year}. The app only works out ${SUPPORTED_YEAR} for now.`);
    const bad = MODELO130_BOXES.find((b) => (boxes[b] ?? '').trim() !== '' && parseSignedAmount(boxes[b]) === null);
    if (bad) return setProblem(`Box ${bad} isn't a valid amount.`);
    const q = Number(quarter) as 1 | 2 | 3;
    const filed = { ...tax.filed, [q]: filedFromBoxes(parsed) };
    // Box 06 is retenciones from 1 January; keep the larger of what's set and what was filed.
    setTax({ filed, retenciones: Math.max(tax.retenciones, parsed['06']) });
    router.back();
    toast(tr('Q{q} {year} Modelo 130 saved', { q, year: SUPPORTED_YEAR }));
  };

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <IconButton icon="chevronLeft" label={tr('Back')} onPress={() => router.back()} />
      <T v="title" style={{ flex: 1 }} numberOfLines={1} adjustsFontSizeToFit>
        Import Modelo 130
      </T>
      {mode && <Chip label={mode === 'free' ? 'Free' : mode === 'sample' ? 'Practice' : 'AI reading'} color={taxText(c)} bg={c.taxSoft} />}
    </View>
  );

  if (step.at !== 'review') {
    const filedQs = ([1, 2, 3] as const).filter((q) => tax.filed[q]);
    return (
      <Screen>
        {header}
        {step.at === 'scanning' ? (
          <Card style={{ alignItems: 'center', gap: 14, paddingVertical: 28 }}>
            <ActivityIndicator color={c.accent} />
            <T v="bold">{tr('Reading the form…')}</T>
            <T v="sub">{mode === 'free' ? 'This takes a second or two.' : 'This takes about 10 to 20 seconds.'}</T>
          </Card>
        ) : (
          <>
            <Card style={{ gap: 8 }}>
              <T v="h3">{tr('Started using the app mid-year?')}</T>
              <T v="sub">
                Upload the Modelo 130 forms you already filed this year. The app takes your income and expenses so far from the
                latest one, so you don&apos;t need to add the earlier months by hand. Budgeting can start from today.
              </T>
              <T v="sub">
                Best: the PDF the Tax Agency gave you when you filed. It&apos;s read exactly, for free, right on your phone. A photo of
                the first page works too. Do one form per quarter.
              </T>
              {filedQs.length > 0 && <Chip label={`Already saved: ${filedQs.map((q) => `Q${q}`).join(', ')}`} />}
            </Card>

            {step.at === 'error' && (
              <View style={softBox(c, c.accentSoft)}>
                <T v="bold" color={c.danger}>
                  {step.message}
                </T>
              </View>
            )}

            {config?.mode === 'sample' && (
              <Pressable onPress={() => router.push('/scan-setup')} style={softBox(c, c.taxSoft)} accessibilityRole="button">
                <T v="bold">{tr('Practice mode')}</T>
                <T v="sub">{tr('Any file shows a sample Q2 form. Tap to change how scans are read.')}</T>
              </Pressable>
            )}

            <BigButton icon="tabTax" label={tr('Choose the PDF')} onPress={pickPdf} />
            {!noOcr && <BigButton icon="camera" label={tr('Take a photo')} onPress={() => pickPhoto('camera')} />}
            {!noOcr && <BigButton icon="image" label={tr('Choose from photos')} onPress={() => pickPhoto('library')} />}
            {noOcr && <T v="sub">{tr('Photos of the form need the test build of the app or AI reading. PDFs work here.')}</T>}
            {mode === 'sample' && <OutlineButton label={tr('Try the sample form')} onPress={() => run(async () => null)} />}
          </>
        )}
        {consent.dialog}
      </Screen>
    );
  }

  return (
    <Screen>
      {header}
      {mode === 'sample' && <Chip label={tr('Sample form: not read from your file')} color={taxText(c)} bg={c.taxSoft} />}

      <Card style={{ gap: 12 }}>
        <View>
          <T v="label">{tr('Result (box 19)')}</T>
          <T v="big">{formatEuro(parsed['19'])}</T>
          <T v="sub">
            {year || 'Year not read'}
            {complementaria ? ' · complementaria' : ''} · income to date {formatEuro(parsed['01'])}
          </T>
        </View>
        <View style={{ gap: 6 }}>
          <T v="bold" style={{ fontSize: 14 }}>
            Quarter
          </T>
          <Choice
            options={[
              { value: '1' as const, label: 'Q1' },
              { value: '2' as const, label: 'Q2' },
              { value: '3' as const, label: 'Q3' },
            ]}
            value={quarter}
            onChange={setQuarter}
          />
          {quarter && tax.filed[Number(quarter) as 1 | 2 | 3] && (
            <T v="sub">This replaces the Q{quarter} figures you saved before.</T>
          )}
        </View>
      </Card>

      {checks.length > 0 && (
        <View style={[softBox(c, c.taxSoft), { gap: 4 }]}>
          <T v="bold" style={{ fontSize: 14 }}>
            Some boxes don&apos;t add up. Compare them with your form:
          </T>
          {checks.map((m) => (
            <T key={m} v="sub">
              {m}
            </T>
          ))}
        </View>
      )}

      <Card style={{ gap: 2, paddingVertical: 8 }}>
        <T v="label" style={{ paddingVertical: 6 }}>
          Boxes as read
        </T>
        {MODELO130_BOXES.map((b, i) => (
          <View key={b} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
            <T v="bold" style={{ width: 28, fontSize: 16 }} color={KEY_BOXES.includes(b) ? c.accent : c.muted}>
              {b}
            </T>
            <T style={{ flex: 1, fontSize: 16 }} numberOfLines={1}>
              {BOX_LABELS[b]}
            </T>
            <TextInput
              value={boxes[b] ?? ''}
              onChangeText={(t) => setBoxes((x) => ({ ...x, [b]: t }))}
              placeholder="0,00"
              placeholderTextColor={c.muted}
              keyboardType="numbers-and-punctuation"
              style={{
                width: 104,
                textAlign: 'right',
                paddingVertical: 10,
                fontFamily: fonts.bodyBold,
                fontSize: 14,
                color: c.ink,
                fontVariant: ['tabular-nums'],
              }}
              accessibilityLabel={`Box ${b}, ${BOX_LABELS[b]}`}
            />
          </View>
        ))}
      </Card>

      <T v="sub">
        Boxes 01 and 02 (income and expenses from 1 January) replace your budget data up to the end of this quarter. Boxes 07, 15, 16
        and 19 are carried into the next quarters, and box 06 sets your retenciones so far.
      </T>

      {problem && (
        <T v="bold" color={c.danger} style={{ textAlign: 'center' }}>
          {problem}
        </T>
      )}
      <PrimaryButton label={quarter ? `Save as filed Q${quarter}` : 'Save'} onPress={save} />
      <PrimaryButton ghost label={tr('Import another')} onPress={() => setStep({ at: 'start' })} />
    </Screen>
  );
}

function BigButton({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 20, backgroundColor: pressed ? c.accentSoft : c.card },
        cardShadow(c),
      ]}
      accessibilityRole="button"
    >
      <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} color={c.icon} size={21} />
      </View>
      <T v="h3">{label}</T>
    </Pressable>
  );
}
