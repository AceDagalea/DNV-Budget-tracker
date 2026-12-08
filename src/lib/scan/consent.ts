/**
 * Consent for AI reading (GDPR art. 6(1)(a) and 7). AI reading sends the photo or PDF to Anthropic
 * through the scanning server, so the person has to agree before the first AI scan on each device.
 * The answer is kept on this device only, with the date and the version of the text they agreed to,
 * and can be withdrawn any time in Settings › Scanning.
 *
 * Bump CONSENT_VERSION when what is sent, or who it goes to, changes: everyone is then asked again.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const CONSENT_VERSION = 1;
const KEY = 'cuenta.ai-scan-consent';

export type AiConsent = { version: number; at: string };

/** Whether a stored answer still counts: it must be for the current version of the consent text. */
export function consentValid(raw: string | null | undefined, version = CONSENT_VERSION): boolean {
  if (!raw) return false;
  try {
    const c = JSON.parse(raw) as Partial<AiConsent>;
    return c.version === version && typeof c.at === 'string';
  } catch {
    return false;
  }
}

export async function hasAiConsent(): Promise<boolean> {
  try {
    return consentValid(await AsyncStorage.getItem(KEY));
  } catch {
    return false;
  }
}

/** Record the person's yes (with today's date), or withdraw it. */
export async function setAiConsent(on: boolean): Promise<void> {
  if (on) await AsyncStorage.setItem(KEY, JSON.stringify({ version: CONSENT_VERSION, at: new Date().toISOString() } satisfies AiConsent));
  else await AsyncStorage.removeItem(KEY);
}
