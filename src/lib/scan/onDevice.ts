/**
 * Free, offline reading on the phone itself.
 *
 * - PDFs: the text layer the Tax Agency's PDF already has is read directly. Works everywhere,
 *   Expo Go included.
 * - Photos: Google ML Kit text recognition. It's a native module, so it's only there in a
 *   development or store build of the app, not in Expo Go. `ocrAvailable()` tells which.
 */
import { requireOptionalNativeModule } from 'expo';
import { File } from 'expo-file-system';

import { MAX_PDF_BYTES, extractPdfText, linesOf } from '../pdf/text';
import type { OcrLine } from '../receipts/receiptText';
import { ScanError } from './common';

type MlKit = { recognizeText(uri: string): Promise<{ blocks: { lines: { text: string; frame: OcrLine['frame'] }[] }[] }> };

let mlkit: MlKit | null | undefined;

/**
 * The ML Kit native module, or null in Expo Go. This asks for it with
 * requireOptionalNativeModule, which returns null when it's missing. Requiring the package
 * itself would throw while the module loads, and Metro reports that as a crash even inside
 * a try/catch. The package's JS is only a thin wrapper around this same call.
 */
function loadMlKit(): MlKit | null {
  if (mlkit === undefined) mlkit = requireOptionalNativeModule<MlKit>('RNMLKitTextRecognition');
  return mlkit;
}

/** Whether this build of the app can read text in photos on the phone. */
export const ocrAvailable = () => loadMlKit() !== null;

export const NEEDS_TEST_BUILD =
  "Reading photos on the phone needs the Cuenta test build, not Expo Go. PDFs work here. You can also turn on AI reading in Settings.";

/** Every line of text ML Kit finds in a photo, with where it sits. */
export async function readPhotoText(uri: string): Promise<OcrLine[]> {
  const kit = loadMlKit();
  if (!kit) throw new ScanError(NEEDS_TEST_BUILD, 'unreadable');
  try {
    const result = await kit.recognizeText(uri);
    return result.blocks.flatMap((b) => b.lines.map((l) => ({ text: l.text, frame: l.frame })));
  } catch {
    throw new ScanError("The photo couldn't be read. Try again.", 'unreadable');
  }
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Base64 to bytes, without relying on atob being there. */
export function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n =
      (B64.indexOf(clean[i]) << 18) |
      (B64.indexOf(clean[i + 1]) << 12) |
      ((i + 2 < clean.length ? B64.indexOf(clean[i + 2]) : 0) << 6) |
      (i + 3 < clean.length ? B64.indexOf(clean[i + 3]) : 0);
    out[o++] = (n >> 16) & 255;
    if (i + 2 < clean.length) out[o++] = (n >> 8) & 255;
    if (i + 3 < clean.length) out[o++] = n & 255;
  }
  return out.subarray(0, o);
}

/**
 * The file's bytes. Android hands back picked files in different shapes (file:// in the cache,
 * sometimes content://, names with spaces or accents), and not every reader copes with all of
 * them, so this tries the readers one after another.
 */
async function readBytes(uri: string): Promise<Uint8Array> {
  const errors: string[] = [];
  const attempts: [string, () => Promise<Uint8Array>][] = [
    ['File.bytes', async () => new Uint8Array(await new File(uri).bytes())],
    ['File.base64', async () => fromBase64(await new File(uri).base64())],
    [
      'legacy',
      async () => {
        const legacy = await import('expo-file-system/legacy');
        return fromBase64(await legacy.readAsStringAsync(uri, { encoding: legacy.EncodingType.Base64 }));
      },
    ],
    ['fetch', async () => new Uint8Array(await (await fetch(uri)).arrayBuffer())],
  ];
  for (const [name, read] of attempts) {
    try {
      if (__DEV__) console.log('[import] reading with', name);
      const bytes = await read();
      if (bytes.length > 0) return bytes;
      errors.push(`${name}: empty`);
    } catch (e) {
      errors.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const detail = __DEV__ ? `\n\nDetails for the maker: ${errors.join(' | ').slice(0, 400)}` : '';
  throw new ScanError(`The PDF couldn't be opened. Try again.${detail}`, 'unreadable');
}

/** The text of a PDF, line by line in reading order, plus any form field values. */
export async function readPdfText(uri: string): Promise<{ lines: string[]; fields: { name: string; value: string }[] }> {
  const bytes = await readBytes(uri);
  if (bytes.length > MAX_PDF_BYTES) throw new ScanError('This PDF is too large. A Modelo 130 from the Tax Agency is much smaller.', 'unreadable');
  try {
    if (__DEV__) console.log('[import] parsing', bytes.length, 'bytes');
    const text = extractPdfText(bytes);
    return { lines: linesOf(text.runs).map((l) => l.text), fields: text.fields };
  } catch (e) {
    if (e instanceof ScanError) throw e;
    const detail = __DEV__ ? `\n\nDetails for the maker: ${e instanceof Error ? e.message : String(e)}` : '';
    throw new ScanError(
      `This PDF couldn't be read. If it's password protected, download it again without a password.${detail}`,
      'unreadable',
    );
  }
}
