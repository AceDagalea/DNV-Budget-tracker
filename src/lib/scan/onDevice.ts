/**
 * Free, offline reading on the phone itself.
 *
 * - PDFs: the text layer the Tax Agency's PDF already has is read directly. Works everywhere,
 *   Expo Go included.
 * - Photos: Google ML Kit text recognition. It's a native module, so it's only there in a
 *   development or store build of the app, not in Expo Go. `ocrAvailable()` tells which.
 */
import { File } from 'expo-file-system';

import { extractPdfText, linesOf } from '../pdf/text';
import type { OcrLine } from '../receipts/receiptText';
import { ScanError } from './common';

type MlKit = { recognizeText(uri: string): Promise<{ blocks: { lines: { text: string; frame: OcrLine['frame'] }[] }[] }> };

let mlkit: MlKit | null | undefined;

function loadMlKit(): MlKit | null {
  if (mlkit !== undefined) return mlkit;
  try {
    // Loading it throws in Expo Go, where the native part doesn't exist.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mlkit = require('@infinitered/react-native-mlkit-text-recognition') as MlKit;
  } catch {
    mlkit = null;
  }
  return mlkit;
}

/** Whether this build of the app can read text in photos on the phone. */
export const ocrAvailable = () => loadMlKit() !== null;

export const NEEDS_TEST_BUILD =
  "Reading photos on the phone needs the DNV Budget test build, not Expo Go. PDFs work here. You can also turn on AI reading in Settings.";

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

/** The text of a PDF, line by line in reading order, plus any form field values. */
export async function readPdfText(uri: string): Promise<{ lines: string[]; fields: { name: string; value: string }[] }> {
  let bytes: Uint8Array;
  try {
    bytes = await new File(uri).bytes();
  } catch {
    throw new ScanError("The PDF couldn't be opened. Try again.", 'unreadable');
  }
  try {
    const text = extractPdfText(bytes);
    return { lines: linesOf(text.runs).map((l) => l.text), fields: text.fields };
  } catch (e) {
    if (e instanceof ScanError) throw e;
    throw new ScanError("This PDF couldn't be read. If it's password protected, download it again without a password.", 'unreadable');
  }
}
