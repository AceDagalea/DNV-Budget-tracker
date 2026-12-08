import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { PREMIUM_FEATURES, isPremium } from '../lib/premium';
import { SCAN_MODEL } from '../lib/scan/common';
import { ocrAvailable } from '../lib/scan/onDevice';
import { COST_PER_SCAN, ScannerConfig, ScannerMode, effectiveMode, isAiMode, loadScannerConfig, saveScannerConfig } from '../lib/scan/scanner';
import { useBudget } from '../state/BudgetContext';
import { Choice, Field, TextField } from '../ui/fields';
import { Card, IconButton, PrimaryButton, Screen, T, softBox } from '../ui/kit';
import { useToast } from '../ui/Toast';
import { taxText, useTheme } from '../ui/theme';
import { tr } from '../i18n';

const FREE_MODES: { value: ScannerMode; label: string }[] = [
  { value: 'free', label: 'On my phone (free)' },
  { value: 'sample', label: 'Practice' },
];
const AI_MODES: { value: ScannerMode; label: string }[] = [
  // The maker's own API key on the phone: development builds only (see effectiveMode).
  ...(__DEV__ ? [{ value: 'key' as ScannerMode, label: 'AI · my API key' }] : []),
  { value: 'server', label: 'AI · scanning server' },
];

const HELP: Record<ScannerMode, string> = {
  free:
    'Read right here on the phone, with no account, no internet and no cost. Modelo 130 PDFs from the Tax Agency are read exactly. Photos are read with the phone’s text recognition: check the lines before saving.',
  sample: 'Every scan shows a sample receipt or a sample Modelo 130, so you can try the screens for free. Nothing is sent anywhere.',
  key:
    'For testing on your own phone. Photos and PDFs go straight from this phone to Anthropic. The key is kept in the phone’s secure keychain, never in the app or in backups. Don’t use this in a version you give to other people.',
  server:
    'For the public app. The phone sends photos and PDFs to your own small server, which holds the API key. Set up the server from server/receipt-scanner in the code.',
};

/** Where scanned receipts and Modelo 130 forms are sent to be read. */
export default function ScanSetup() {
  const { c } = useTheme();
  const toast = useToast();
  const { prefs } = useBudget();
  const premium = isPremium(prefs);
  const [config, setConfig] = useState<ScannerConfig | null>(null);

  useEffect(() => {
    loadScannerConfig().then((cfg) => setConfig({ ...cfg, mode: effectiveMode(cfg, premium) }));
  }, [premium]);
  if (!config) return <Screen>{null}</Screen>;

  const set = (update: Partial<ScannerConfig>) => setConfig({ ...config, ...update });
  const save = async () => {
    await saveScannerConfig(config);
    toast(tr('Scanning saved'));
    router.back();
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconButton icon="chevronLeft" label={tr('Back')} onPress={() => router.back()} />
        <T v="title">{tr('Scanning')}</T>
      </View>

      <Card style={{ gap: 12 }}>
        <Field label={tr('Read receipts and forms with')}>
          <Choice options={premium ? [...FREE_MODES, ...AI_MODES] : FREE_MODES} value={config.mode} onChange={(mode) => set({ mode })} />
        </Field>
        <T v="sub">{HELP[config.mode]}</T>
        {config.mode === 'free' && !ocrAvailable() && (
          <T v="sub" color={taxText(c)}>
            This copy of the app (Expo Go) can read PDFs but not photos. Photos need the Autónomo+ test build.
          </T>
        )}

        {config.mode === 'key' && (
          <Field label={tr('Anthropic API key')} help="Starts with sk-ant-. Create one at console.anthropic.com › API keys.">
            <TextField value={config.apiKey ?? ''} onChangeText={(apiKey) => set({ apiKey })} label={tr('Anthropic API key')} placeholder={tr('sk-ant-…')} secure />
          </Field>
        )}
        {config.mode === 'server' && (
          <>
            <Field label={tr('Server address')}>
              <TextField
                value={config.serverUrl ?? ''}
                onChangeText={(serverUrl) => set({ serverUrl })}
                label={tr('Server address')}
                plain
                placeholder={tr('https://receipts.example.workers.dev')}
              />
            </Field>
            <Field label={tr('App token')} help="The APP_TOKEN you set on the server.">
              <TextField value={config.serverToken ?? ''} onChangeText={(serverToken) => set({ serverToken })} label={tr('App token')} secure />
            </Field>
          </>
        )}
      </Card>

      {!premium && (
        <View style={softBox(c, c.taxSoft)}>
          <T v="bold">{PREMIUM_FEATURES.aiScan.title} is a Premium upgrade</T>
          <T v="sub">{PREMIUM_FEATURES.aiScan.blurb}</T>
        </View>
      )}

      {isAiMode(config.mode) && (
        <View style={softBox(c, c.taxSoft)}>
          <T v="bold">Cost: {COST_PER_SCAN} per scan</T>
          <T v="sub">
            Billed by Anthropic to the account that owns the key ({SCAN_MODEL}). 100 scans a month is roughly 2 to 4 US dollars. Set a monthly
            spend limit in the Anthropic console to be safe.
          </T>
        </View>
      )}

      <PrimaryButton label={tr('Save')} onPress={save} />
    </Screen>
  );
}
