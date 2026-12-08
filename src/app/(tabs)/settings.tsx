import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, Share, View } from 'react-native';

import { useAddSheet } from '../../features/AddSheet';
import { useAiConsent } from '../../features/AiConsent';
import { canLock, unlock } from '../../features/AppLock';
import { getLanguage, tr } from '../../i18n';
import { Prefs, emptyMonth, partnerOn } from '../../lib/budget';
import { DEFAULT_REMINDERS, askPermission } from '../../lib/notify';
import { isPremium } from '../../lib/premium';
import { hasAiConsent, setAiConsent } from '../../lib/scan/consent';
import { ScannerMode, loadScannerConfig } from '../../lib/scan/scanner';
import { useBudget } from '../../state/BudgetContext';
import { useSync } from '../../state/SyncContext';
import { Icon } from '../../ui/Icon';
import { Choice, OptionList } from '../../ui/fields';
import { Card, Hero, PageTitle, PrimaryButton, Screen, T, ToggleRow } from '../../ui/kit';
import { useToast } from '../../ui/Toast';
import { TextSize, fonts, useTheme } from '../../ui/theme';

const VERSION = '1.0.0';
const SCANNER_LABEL: Record<ScannerMode, string> = { free: 'On phone', sample: 'Practice', key: 'AI · your key', server: 'AI · server' };

export default function Settings() {
  const { c } = useTheme();
  const toast = useToast();
  const { data, currentMonth, prefs, setPrefs, tax, setTax, resetAll, replaceData } = useBudget();
  const [confirmReset, setConfirmReset] = useState(false);
  const [scanner, setScanner] = useState<ScannerMode | null>(null);
  useFocusEffect(
    useCallback(() => {
      loadScannerConfig().then((cfg) => setScanner(cfg.mode));
      hasAiConsent().then(setAiOk);
    }, []),
  );
  // Consent for AI reading: given before the first AI scan, withdrawn here.
  const [aiOk, setAiOk] = useState(false);
  const consent = useAiConsent();
  const toggleAi = async (on: boolean) => {
    if (on) return setAiOk(await consent.ensure());
    await setAiConsent(false);
    setAiOk(false);
    toast(tr('AI reading consent withdrawn'));
  };
  const premium = isPremium(prefs);
  const sync = useSync();
  const syncLabel = {
    unconfigured: tr('Off'),
    signedOut: tr('Off'),
    noHousehold: tr('Set up'),
    locked: tr('Locked'),
    ready: sync.error ? tr('Not synced') : tr('On'),
  }[sync.status.kind];
  const reminders = prefs.reminders ?? DEFAULT_REMINDERS;
  const [lockable, setLockable] = useState(false);
  useEffect(() => {
    canLock().then(setLockable);
  }, []);
  const record = data.months[currentMonth] ?? emptyMonth(currentMonth);

  const names = useMemo(() => {
    const out: string[] = [];
    record.incomes.forEach((i) => !out.includes(i.name) && out.push(i.name));
    return out;
  }, [record]);
  const partner = partnerOn(prefs, record);
  // Without a partner budget, only show the person using the phone.
  // The person using this phone: their real name and initial on the card at the top.
  const me = prefs.me && names.includes(prefs.me) ? prefs.me : names[0];
  const others = names.filter((n) => n !== me);
  const openSheet = useAddSheet();

  const exportData = () => {
    Share.share({ title: 'Cuenta backup', message: JSON.stringify(data, null, 2) }).catch(() => {});
  };
  const reset = () => {
    if (!confirmReset) return setConfirmReset(true);
    const before = data;
    resetAll();
    setConfirmReset(false);
    toast(tr('All data deleted'), () => replaceData(before));
  };

  return (
    <Screen>
      <PageTitle es="Ajustes" title={tr('Settings')} />

      <Hero strip>
        {me ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View
              style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}
              accessibilityElementsHidden
              importantForAccessibility="no"
            >
              <T maxScale={1.15} style={{ fontFamily: fonts.display, fontSize: 28, lineHeight: 32 }} color={c.pine}>
                {me.slice(0, 1).toUpperCase()}
              </T>
            </View>
            <View style={{ flex: 1 }}>
              <T v="h3" color="#fff" numberOfLines={2}>
                {me}
              </T>
              <T v="sub" color={c.onPineMuted}>
                {partner && others.length
                  ? tr('Shared budget with {names}', { names: others.join(', ') })
                  : tr('Personal budget')}
                {' · '}
                {tr(tax.incomeFrom === 'invoices' || tax.autonomoIncome === me ? 'Self-employed in Spain' : 'Spain')}
              </T>
            </View>
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            <T v="h3" color="#fff">
              {tr('Add your name and income to get started')}
            </T>
            <PrimaryButton accent label={tr('Add income')} onPress={() => openSheet({ kind: 'incomes' })} />
          </View>
        )}
      </Hero>

      <Group title={tr('Text size and language')}>
        <Row icon="text" title={tr('Text size')} sub={tr('Makes all the words and numbers in the app bigger.')}>
          <Choice<TextSize>
            options={[
              { value: 'standard', label: 'Standard' },
              { value: 'large', label: 'Large' },
              { value: 'larger', label: 'Larger' },
            ]}
            value={prefs.textSize ?? 'standard'}
            onChange={(textSize) => setPrefs({ textSize })}
          />
        </Row>
        <Row icon="globe" title={tr('Language')} last>
          <Choice
            options={[
              { value: 'en', label: 'English' },
              { value: 'es', label: 'Español' },
            ]}
            value={prefs.language ?? getLanguage()}
            onChange={(language) => setPrefs({ language: language as 'es' | 'en' })}
          />
        </Row>
      </Group>

      <Group title={tr('Household')}>
        <Row
          icon="people"
          color={c.ian}
          title={tr('People and incomes')}
          value={names.join(', ') || tr('None yet')}
          onPress={() => router.navigate('/budget')}
        />
        {names.length > 0 && (
          <Row icon="people" color={c.ana} title={tr('Which one is you?')} sub={tr('New spending is paid by you unless you change it.')}>
            <Choice options={names.map((n) => ({ value: n, label: n }))} value={prefs.me} onChange={(me) => setPrefs({ me })} />
          </Row>
        )}
        <Row icon="work" title={tr('Who is self-employed (autónomo)?')} sub={tr('Turns on the Tax tab estimate and business expenses.')}>
          <OptionList
            label={tr('Who is self-employed (autónomo)?')}
            options={[
              ...names.map((n) => ({ value: n, label: n, hint: tr('Their income counts for Modelo 130.') })),
              { value: '', label: tr('Nobody'), hint: tr('No tax estimate. Turn this on any time.') },
            ]}
            value={tax.autonomoIncome ?? ''}
            onChange={(v) => setTax({ autonomoIncome: v || undefined })}
          />
        </Row>
        <Row icon="people" color={c.ana} title={tr('Partner budget')} sub={tr('Share the budget with a partner: both incomes, who paid, fair split.')}>
          <Choice
            options={[
              { value: 'on', label: 'Shared' },
              { value: 'off', label: 'Just me' },
            ]}
            value={partner ? 'on' : 'off'}
            onChange={(v) => setPrefs({ partner: v === 'on' })}
          />
        </Row>
        {partner && (
          <Row icon="split" color="#3D8EF0" title={tr('Shared costs split')} sub={tr('How bills without a payer are shared.')}>
            <Choice<Prefs['split']>
              options={[
                { value: 'income', label: 'By income' },
                { value: 'equal', label: '50 / 50' },
              ]}
              value={prefs.split}
              onChange={(split) => setPrefs({ split })}
            />
          </Row>
        )}
      </Group>

      <Group title={tr('Business')}>
        <Row
          icon="briefcase"
          color={c.accent}
          title={tr('Business details')}
          sub={tr('Name, NIF and address for your invoices.')}
          value={data.business?.name || tr('Not set')}
          onPress={() => router.push('/business')}
        />
        <Row icon="invoice" color={c.icon} title={tr('Invoices')} value={String((data.invoices ?? []).length)} onPress={() => router.push('/invoices')} />
        <Row icon="people" color={c.icon} title={tr('Clients')} value={String((data.clients ?? []).length)} onPress={() => router.push('/clients')} />
        <Row icon="target" color={c.save} title={tr('Savings goals')} value={String((data.goals ?? []).length)} onPress={() => router.push('/goals')} />
        {__DEV__ && (
          <View style={{ paddingVertical: 10 }}>
            <ToggleRow
              title={tr('Invoice issuing (test)')}
              sub={tr('Development builds only. Issuing invoices from the app stays off in store builds until records can be sent to the AEAT (Veri*factu).')}
              value={prefs.invoiceIssuing !== false}
              onChange={(v) => setPrefs({ invoiceIssuing: v })}
            />
          </View>
        )}
      </Group>

      <Group title={tr('Reminders and privacy')}>
        <Row icon="bell" color="#E08A00" title={tr('Tax deadline reminders')} sub={tr('A notification before each filing window closes.')}>
          <Choice
            options={[
              { value: 'off', label: tr('Off') },
              { value: '10,2', label: tr('10 and 2 days before') },
              { value: '15,5,1', label: tr('15, 5 and 1 days before') },
            ]}
            value={reminders.on ? reminders.daysBefore.join(',') : 'off'}
            onChange={async (v) => {
              if (v === 'off') return setPrefs({ reminders: { ...reminders, on: false } });
              if (!(await askPermission())) return toast(tr('Allow notifications for Cuenta in your phone settings'));
              setPrefs({ reminders: { ...reminders, on: true, daysBefore: v.split(',').map(Number) } });
            }}
          />
        </Row>
        <View style={{ paddingVertical: 10 }}>
          <ToggleRow
            title={tr('Hide amounts')}
            sub={tr('Shows •••• instead of money, for busy places. Tap the eye on Home to switch, hold it to peek.')}
            value={!!prefs.hideAmounts}
            onChange={(v) => setPrefs({ hideAmounts: v })}
          />
        </View>
        {lockable && (
          <View style={{ paddingVertical: 10 }}>
            <ToggleRow
              title={tr('Lock with Face ID or fingerprint')}
              sub={tr('Asks when the app opens, and after a minute away.')}
              value={!!prefs.lock}
              onChange={async (v) => {
                if (v && !(await unlock())) return;
                setPrefs({ lock: v });
              }}
            />
          </View>
        )}
      </Group>

      <Group title={tr('App')}>
        <Row icon="restart" title={tr('Run the setup again')} onPress={() => setPrefs({ onboarded: false })} last />
      </Group>

      <Group title={tr('Scanning')}>
        <Row
          icon="receipt"
          color={c.tax}
          title={tr('Scan receipts')}
          sub={tr('Add groceries from a photo of the receipt.')}
          onPress={() => router.push('/receipt')}
        />
        <Row
          icon="tabTax"
          color={c.tax}
          title={tr('Import filed Modelo 130')}
          sub={tr('Catch up on tax without backdating months.')}
          onPress={() => router.push('/modelo130-import')}
        />
        <Row
          icon="sparkle"
          color={c.tax}
          title={tr('How scans are read')}
          sub={tr(premium ? 'Free on your phone, or AI reading.' : 'Free on your phone. AI reading is Premium.')}
          value={scanner ? SCANNER_LABEL[premium || (scanner !== 'key' && scanner !== 'server') ? scanner : 'free'] : undefined}
          onPress={() => router.push('/scan-setup')}
        />
        {premium && (
          <View style={{ paddingVertical: 10, borderBottomWidth: __DEV__ ? 1 : 0, borderBottomColor: c.divider }}>
            <ToggleRow
              title={tr('Allow AI reading')}
              sub={tr('Lets Cuenta send the photos and PDFs you scan to Anthropic to be read. Off means you’ll be asked again before an AI scan.')}
              value={aiOk}
              onChange={toggleAi}
            />
          </View>
        )}
        {__DEV__ && (
          <View style={{ paddingVertical: 10 }}>
            <ToggleRow
              title={tr('Maker unlock')}
              sub={tr('Development builds only. Turns on Premium (AI reading) on this phone. Switch off to see the free app.')}
              value={prefs.makerUnlock !== false}
              onChange={(v) => setPrefs({ makerUnlock: v })}
            />
          </View>
        )}
        {consent.dialog}
      </Group>

      <Group title={tr('Your data')}>
        <Row
          icon="sync"
          color="#3D8EF0"
          title={tr('Account & sync')}
          sub={tr('Your phone, your partner’s phone and the web app, with the same data. Encrypted on your device.')}
          value={syncLabel}
          onPress={() => router.push('/account')}
        />
        <Row icon="shield" color="#0F9BB5" title={tr('Export a backup')} sub={tr('Share all your data as a text file.')} onPress={exportData} />
        <Row
          icon="trash"
          color={c.danger}
          title={tr(confirmReset ? 'Tap again to delete everything' : 'Delete all data')}
          sub={sync.status.kind === 'ready' ? tr('Also deletes it on your partner’s and your other synced devices.') : undefined}
          danger={confirmReset}
          onPress={reset}
        />
      </Group>

      <Group title={tr('About')}>
        <Row icon="info" color="#7D8D8A" title={tr('Version')} value={VERSION} />
      </Group>
      <T v="sub" style={{ textAlign: 'center' }}>
        {tr(sync.status.kind === 'ready' ? 'Your data is on this device and encrypted in the cloud.' : 'Your data stays on this device.')}{' '}
        {tr('Tax figures are estimates, not tax advice.')}
      </T>
    </Screen>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8, marginTop: 8 }}>
      <T v="h3" style={{ marginHorizontal: 2 }} accessibilityRole="header">
        {title}
      </T>
      <Card style={{ paddingVertical: 0, paddingHorizontal: 16 }}>{children}</Card>
    </View>
  );
}

/** A settings row: Teja icon, title, optional explanation, value or chevron. Rows with a control show it underneath. */
function Row({
  icon,
  title,
  sub,
  value,
  onPress,
  danger,
  last,
  children,
}: {
  icon: string;
  /** Kept for older call sites: rows use the Teja icon colour, or red for danger. */
  color?: string;
  title: string;
  sub?: string;
  value?: string;
  onPress?: () => void;
  danger?: boolean;
  last?: boolean;
  children?: ReactNode;
}) {
  const { c } = useTheme();
  const tint = icon === 'trash' || danger ? c.danger : c.icon;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        { minHeight: 64, justifyContent: 'center', paddingVertical: 14, gap: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.divider },
        pressed && { opacity: 0.7 },
      ]}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? [title, value].filter(Boolean).join(', ') : undefined}
      accessibilityHint={onPress ? sub : undefined}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: tint === c.danger ? c.danger + '14' : c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} color={tint} size={20} />
        </View>
        <View style={{ flex: 1 }}>
          <T v="bold" color={danger ? c.danger : c.ink}>
            {title}
          </T>
          {sub && <T v="sub">{sub}</T>}
        </View>
        {value ? (
          <T v="sub" numberOfLines={1} style={{ maxWidth: 150 }}>
            {value}
          </T>
        ) : null}
        {onPress && <Icon name="chevronRight" color={c.muted} size={18} />}
      </View>
      {children && <View style={{ paddingLeft: 54 }}>{children}</View>}
    </Pressable>
  );
}
