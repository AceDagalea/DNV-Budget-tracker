/**
 * App side of receipt scanning: where the photo is sent, and the secrets that go with it.
 *
 * Secrets (an API key or a server token) are typed in on the phone and kept in the
 * device keychain with expo-secure-store. They are never in the app bundle or in the
 * budget data, so they don't end up in a backup export either.
 */
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as SecureStore from 'expo-secure-store';

import { ReceiptError, ReceiptImage, ScannedReceipt, receiptFromMessage, receiptRequest } from './receipt';
import { SAMPLE_RECEIPT } from './sample';

export type ScannerMode = 'sample' | 'key' | 'server';

export type ScannerConfig = {
  mode: ScannerMode;
  /** mode 'key': the maker's own Anthropic API key. */
  apiKey?: string;
  /** mode 'server': the scanning server's address and the token it expects. */
  serverUrl?: string;
  serverToken?: string;
};

const KEY = 'dnv-budget.receipt-scanner';

export async function loadScannerConfig(): Promise<ScannerConfig> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    if (raw) return { mode: 'sample', ...JSON.parse(raw) };
  } catch {
    // fall through to the default
  }
  return { mode: 'sample' };
}

export async function saveScannerConfig(config: ScannerConfig): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify(config));
}

/** Shrink the photo before sending: smaller uploads, fewer image tokens, same readability. */
export async function prepareImage(uri: string, width: number): Promise<ReceiptImage> {
  const ctx = ImageManipulator.manipulate(uri);
  if (width > 1400) ctx.resize({ width: 1400 });
  const ref = await ctx.renderAsync();
  const out = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: true });
  if (!out.base64) throw new ReceiptError("The photo couldn't be prepared. Try again.", 'unreadable');
  return { base64: out.base64, mediaType: 'image/jpeg' };
}

export async function scanReceipt(image: ReceiptImage | null, config: ScannerConfig): Promise<ScannedReceipt> {
  if (config.mode === 'sample' || !image) {
    await new Promise((r) => setTimeout(r, 1200));
    return SAMPLE_RECEIPT;
  }
  if (config.mode === 'key') return scanWithKey(image, config.apiKey ?? '');
  return scanWithServer(image, config.serverUrl ?? '', config.serverToken ?? '');
}

/**
 * Maker test mode: call the Claude API straight from the phone.
 * This uses plain fetch rather than the Anthropic SDK, because the SDK doesn't load under
 * Metro/Hermes (a circular import crashes at start-up). The server uses the SDK.
 */
async function scanWithKey(image: ReceiptImage, apiKey: string): Promise<ScannedReceipt> {
  if (!apiKey.trim()) throw new ReceiptError('Add your API key in Settings › Scan receipts first.', 'auth');
  const { betas, ...body } = receiptRequest(image);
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
    throw new ReceiptError('No connection. Check your internet and try again.', 'network');
  }
  const json = (await res.json().catch(() => null)) as
    | (Parameters<typeof receiptFromMessage>[0] & { error?: { message?: string } })
    | null;
  if (res.ok && json) return receiptFromMessage(json);
  const detail = json?.error?.message ?? '';
  if (res.status === 401 || res.status === 403)
    throw new ReceiptError('The API key was not accepted. Check it in Settings › Scan receipts.', 'auth');
  if (res.status === 429) throw new ReceiptError('Too many scans right now. Try again in a minute.', 'limit');
  if (res.status === 400 && /credit/i.test(detail)) throw new ReceiptError('Your Anthropic account is out of credit.', 'limit');
  throw new ReceiptError(`The scanner had a problem (${res.status}). Try again.`, 'server');
}

async function scanWithServer(image: ReceiptImage, url: string, token: string): Promise<ScannedReceipt> {
  if (!/^https:\/\//.test(url.trim())) throw new ReceiptError('Add the scanning server address in Settings › Scan receipts.', 'auth');
  let res: Response;
  try {
    res = await fetch(url.trim().replace(/\/+$/, '') + '/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token.trim()}` },
      body: JSON.stringify({ image: image.base64, mediaType: image.mediaType }),
    });
  } catch {
    throw new ReceiptError('No connection. Check your internet and try again.', 'network');
  }
  const body = (await res.json().catch(() => null)) as { receipt?: ScannedReceipt; error?: string; kind?: ReceiptError['kind'] } | null;
  if (res.ok && body?.receipt) return body.receipt;
  if (res.status === 401) throw new ReceiptError('The scanning server did not accept the app token.', 'auth');
  throw new ReceiptError(body?.error ?? `The scanning server had a problem (${res.status}).`, body?.kind ?? 'server');
}

/**
 * Rough cost of one scan with the current model (Claude Opus 5.5: $4 per million input tokens,
 * $20 per million output tokens). A 1400 px receipt photo is about 1,600 to 2,600 image tokens,
 * plus about 500 tokens of instructions, and the answer with reasoning is 600 to 1,500 tokens.
 */
export const COST_PER_SCAN = 'about 2 to 4 US cents';
