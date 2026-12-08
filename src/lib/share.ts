/** Turn HTML into a PDF and open the share sheet (or the print dialog on the web). */
import { Platform } from 'react-native';

export async function sharePdf(html: string, fileName: string): Promise<void> {
  const Print = await import('expo-print');
  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  const Sharing = await import('expo-sharing');
  let target = uri;
  try {
    const { File, Paths } = await import('expo-file-system');
    const safe = fileName.replace(/[^\w.-]+/g, '_');
    const dest = new File(Paths.cache, safe.endsWith('.pdf') ? safe : `${safe}.pdf`);
    if (dest.exists) dest.delete();
    await new File(uri).copy(dest);
    target = dest.uri;
  } catch {
    // Keep the printed file's own name.
  }
  await Sharing.shareAsync(target, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: fileName });
}

/** Write text files (e.g. CSV) and share them one after the other. */
export async function shareTextFile(text: string, fileName: string, mimeType: string): Promise<void> {
  if (Platform.OS === 'web') {
    const blob = new Blob([text], { type: mimeType });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    a.click();
    return;
  }
  const { File, Paths } = await import('expo-file-system');
  const f = new File(Paths.cache, fileName.replace(/[^\w.-]+/g, '_'));
  if (f.exists) f.delete();
  f.create();
  await f.write(text);
  const Sharing = await import('expo-sharing');
  await Sharing.shareAsync(f.uri, { mimeType, dialogTitle: fileName });
}
