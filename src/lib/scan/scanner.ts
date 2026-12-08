/**
 * App side of document scanning (receipts, Modelo 130 forms): where the file is sent, and the
 * secrets that go with it.
 *
 * Secrets (an API key or a server token) are typed in on the phone and kept in the
 * device keychain with expo-secure-store. They are never in the app bundle or in the
 * budget data, so they don't end up in a backup export either.
 */
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as SecureStore from 'expo-secure-store';

import { ScannedReceipt, receiptFromMessage } from '../receipts/receipt';
import { receiptFromLines, rowsOf } from '../receipts/receiptText';
import { tr } from '../../i18n';
import { SAMPLE_RECEIPT } from '../receipts/sample';
import { SAMPLE_MODELO130, ScannedModelo130, modelo130FromMessage } from '../tax/modelo130Scan';
import { requireModelo130 } from '../tax/modelo130Text';
import { ScanError, ScanFile, ScanMessage } from './common';
import { hasAiConsent } from './consent';
import { readPdfText, readPhotoText } from './onDevice';
import { ScanKind, requestFor } from './requests';

/**
 * free: read on the phone, no account or cost (the default).
 * sample: practice mode, always shows the sample receipt or form.
 * key / server: AI reading with Claude, a Premium upgrade.
 */
export type ScannerMode = 'free' | 'sample' | 'key' | 'server';

export const isAiMode = (mode: ScannerMode) => mode === 'key' || mode === 'server';

/**
 * The mode actually used: AI reading only counts when Premium is on, and "My API key" (the
 * maker's own Anthropic key on the phone) only works in development builds, never in a store build.
 */
export const effectiveMode = (config: ScannerConfig, premium: boolean, dev: boolean = __DEV__): ScannerMode => {
  if (isAiMode(config.mode) && !premium) return 'free';
  if (config.mode === 'key' && !dev) return 'free';
  return config.mode;
};

/** A photo or file the person picked. */
export type Picked = { uri: string; pdf: boolean; width: number };

export type ScannerConfig = {
  mode: ScannerMode;
  /** mode 'key': the maker's own Anthropic API key. */
  apiKey?: string;
  /** mode 'server': the scanning server's address and the token it expects. */
  serverUrl?: string;
  serverToken?: string;
};

const KEY = 'dnv-budget.receipt-scanner';

/**
 * Keys only open while the phone is unlocked, and never leave this phone: not in iCloud Keychain,
 * not in a device backup, not on a new phone restored from one.
 */
const SECURE_OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export async function loadScannerConfig(): Promise<ScannerConfig> {
  try {
    const raw = await SecureStore.getItemAsync(KEY, SECURE_OPTIONS);
    if (raw) return { mode: 'free', ...JSON.parse(raw) };
  } catch {
    // fall through to the default
  }
  return { mode: 'free' };
}

export async function saveScannerConfig(config: ScannerConfig): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify(config), SECURE_OPTIONS);
}

/** Shrink the photo before sending: smaller uploads, fewer image tokens, same readability. */
export async function prepareImage(uri: string, width: number, maxWidth = 1400): Promise<ScanFile> {
  const ctx = ImageManipulator.manipulate(uri);
  if (width > maxWidth) ctx.resize({ width: maxWidth });
  const ref = await ctx.renderAsync();
  const out = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: true });
  if (!out.base64) throw new ScanError("The photo couldn't be prepared. Try again.", 'unreadable');
  return { base64: out.base64, mediaType: 'image/jpeg' };
}

/** A picked PDF, read as base64. */
export async function preparePdf(uri: string): Promise<ScanFile> {
  try {
    return { base64: await new File(uri).base64(), mediaType: 'application/pdf' };
  } catch {
    throw new ScanError("The PDF couldn't be opened. Try again.", 'unreadable');
  }
}

const practice = () => new Promise((r) => setTimeout(r, 1200));

/** Read a receipt photo. `null` (or practice mode) gives the sample receipt. */
export async function scanReceipt(picked: Picked | null, mode: ScannerMode, config: ScannerConfig): Promise<ScannedReceipt> {
  if (mode === 'sample' || !picked) {
    await practice();
    return SAMPLE_RECEIPT;
  }
  if (mode === 'free') return receiptFromLines(await readPhotoText(picked.uri));
  return receiptFromMessage(await send('receipt', await prepareImage(picked.uri, picked.width), config));
}

/** Read a filed Modelo 130, PDF or photo. `null` (or practice mode) gives the sample form. */
export async function scanModelo130(picked: Picked | null, mode: ScannerMode, config: ScannerConfig): Promise<ScannedModelo130> {
  if (mode === 'sample' || !picked) {
    await practice();
    return SAMPLE_MODELO130;
  }
  if (mode === 'free') {
    if (picked.pdf) {
      const { lines, fields } = await readPdfText(picked.uri);
      return requireModelo130(lines, fields);
    }
    return requireModelo130(rowsOf(await readPhotoText(picked.uri)), [], 'photo');
  }
  const file = picked.pdf ? await preparePdf(picked.uri) : await prepareImage(picked.uri, picked.width, 2000);
  return modelo130FromMessage(await send('modelo130', file, config));
}

async function send(kind: ScanKind, file: ScanFile, config: ScannerConfig): Promise<ScanMessage> {
  // Backstop for the consent screen: nothing leaves the device for AI reading without a yes on this device.
  if (!(await hasAiConsent())) throw new ScanError(tr('AI reading needs your OK first. Turn it on in Settings › Scanning.'), 'consent');
  if (config.mode === 'key') return sendWithKey(kind, file, config.apiKey ?? '');
  return sendWithServer(kind, file, config.serverUrl ?? '', config.serverToken ?? '');
}

/**
 * Maker test mode: call the Claude API straight from the phone.
 * This uses plain fetch rather than the Anthropic SDK, because the SDK doesn't load under
 * Metro/Hermes (a circular import crashes at start-up). The server uses the SDK.
 */
async function sendWithKey(kind: ScanKind, file: ScanFile, apiKey: string): Promise<ScanMessage> {
  if (!apiKey.trim()) throw new ScanError('Add your API key in Settings › Scanning first.', 'auth');
  const { betas, ...body } = requestFor(kind, file);
  let res: Response;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey.trim(),
        'anthropic-version': '2026-10-21',
        'anthropic-beta': (betas ?? []).join(','),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ScanError('No connection. Check your internet and try again.', 'network');
  }
  const json = (await res.json().catch(() => null)) as (ScanMessage & { error?: { message?: string } }) | null;
  if (res.ok && json) return json;
  const detail = json?.error?.message ?? '';
  if (res.status === 401 || res.status === 403)
    throw new ScanError('The API key was not accepted. Check it in Settings › Scanning.', 'auth');
  if (res.status === 429) throw new ScanError('Too many scans right now. Try again in a minute.', 'limit');
  if (res.status === 400 && /credit/i.test(detail)) throw new ScanError('Your Anthropic account is out of credit.', 'limit');
  throw new ScanError(`The scanner had a problem (${res.status}). Try again.`, 'server');
}

async function sendWithServer(kind: ScanKind, file: ScanFile, url: string, token: string): Promise<ScanMessage> {
  if (!/^https:\/\//.test(url.trim())) throw new ScanError('Add the scanning server address in Settings › Scanning.', 'auth');
  let res: Response;
  try {
    res = await fetch(url.trim().replace(/\/+$/, '') + '/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token.trim()}` },
      body: JSON.stringify({ kind, file: file.base64, mediaType: file.mediaType }),
    });
  } catch {
    throw new ScanError('No connection. Check your internet and try again.', 'network');
  }
  const body = (await res.json().catch(() => null)) as { message?: ScanMessage; error?: string; kind?: ScanError['kind'] } | null;
  if (res.ok && body?.message) return body.message;
  if (res.status === 401) throw new ScanError('The scanning server did not accept the app token.', 'auth');
  throw new ScanError(body?.error ?? `The scanning server had a problem (${res.status}).`, body?.kind ?? 'server');
}

/**
 * Rough cost of one scan (a receipt, or a one or two page Modelo 130) with the current model (Claude Opus 5.5: $4 per million input tokens,
 * $20 per million output tokens). A 1400 px receipt photo is about 1,600 to 2,600 image tokens,
 * plus about 500 tokens of instructions, and the answer with reasoning is 600 to 1,500 tokens.
 */
export const COST_PER_SCAN = 'about 2 to 4 US cents';
