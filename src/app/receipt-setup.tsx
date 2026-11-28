import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { RECEIPT_MODEL } from '../lib/receipts/receipt';
import { COST_PER_SCAN, ScannerConfig, ScannerMode, loadScannerConfig, saveScannerConfig } from '../lib/receipts/scanner';
import { Choice, Field, TextField } from '../ui/fields';
import { Card, IconButton, PrimaryButton, Screen, T, softBox } from '../ui/kit';
import { useToast } from '../ui/Toast';
import { useTheme } from '../ui/theme';

const MODES: { value: ScannerMode; label: string }[] = [
  { value: 'sample', label: 'Practice' },
  { value: 'key', label: 'My API key' },
  { value: 'server', label: 'Scanning server' },
];

const HELP: Record<ScannerMode, string> = {
  sample: 'Every scan shows a sample receipt, so you can try the screens for free. Nothing is sent anywhere.',
  key:
    'For testing on your own phone. The photo goes straight from this phone to Anthropic. The key is kept in the phone’s secure keychain, never in the app or in backups. Don’t use this in a version you give to other people.',
  server:
    'For the public app. The phone sends the photo to your own small server, which holds the API key. Set up the server from server/receipt-scanner in the code.',
};

/** Where scanned receipt photos are sent to be read. */
export default function ReceiptSetup() {
  const { c } = useTheme();
  const toast = useToast();
  const [config, setConfig] = useState<ScannerConfig | null>(null);

  useEffect(() => {
    loadScannerConfig().then(setConfig);
  }, []);
  if (!config) return <Screen>{null}</Screen>;

  const set = (update: Partial<ScannerConfig>) => setConfig({ ...config, ...update });
  const save = async () => {
    await saveScannerConfig(config);
    toast('Receipt scanning saved');
    router.back();
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconButton icon="chevronLeft" label="Back" onPress={() => router.back()} />
        <T v="title">Receipt scanning</T>
      </View>

      <Card style={{ gap: 12 }}>
        <Field label="Read receipts with">
          <Choice options={MODES} value={config.mode} onChange={(mode) => set({ mode })} />
        </Field>
        <T v="sub">{HELP[config.mode]}</T>

        {config.mode === 'key' && (
          <Field label="Anthropic API key" help="Starts with sk-ant-. Create one at console.anthropic.com › API keys.">
            <TextField value={config.apiKey ?? ''} onChangeText={(apiKey) => set({ apiKey })} label="Anthropic API key" placeholder="sk-ant-…" secure />
          </Field>
        )}
        {config.mode === 'server' && (
          <>
            <Field label="Server address">
              <TextField
                value={config.serverUrl ?? ''}
                onChangeText={(serverUrl) => set({ serverUrl })}
                label="Server address"
                plain
                placeholder="https://receipts.example.workers.dev"
              />
            </Field>
            <Field label="App token" help="The APP_TOKEN you set on the server.">
              <TextField value={config.serverToken ?? ''} onChangeText={(serverToken) => set({ serverToken })} label="App token" secure />
            </Field>
          </>
        )}
      </Card>

      {config.mode !== 'sample' && (
        <View style={softBox(c, c.taxSoft)}>
          <T v="bold">Cost: {COST_PER_SCAN} per receipt</T>
          <T v="sub">
            Billed by Anthropic to the account that owns the key ({RECEIPT_MODEL}). 100 receipts a month is roughly 2 to 4 US dollars. Set a monthly
            spend limit in the Anthropic console to be safe.
          </T>
        </View>
      )}

      <PrimaryButton label="Save" onPress={save} />
    </Screen>
  );
}
