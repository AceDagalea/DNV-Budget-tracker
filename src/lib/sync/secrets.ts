/**
 * Small secrets kept on this device only: the sign-in session and the unlocked data key.
 * Phones: the keychain / keystore, readable only while unlocked, never in backups.
 * The browser version is in secrets.web.ts.
 */
import * as SecureStore from 'expo-secure-store';

const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const name = (key: string) => `autonomo-plus.${key}`;

export const secrets = {
  async get(key: string): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(name(key), OPTIONS);
    } catch {
      return null;
    }
  },
  /** `remember` only matters in the browser; phones always keep it in the keychain. */
  async set(key: string, value: string, _remember = true): Promise<void> {
    await SecureStore.setItemAsync(name(key), value, OPTIONS);
  },
  async remove(key: string): Promise<void> {
    await SecureStore.deleteItemAsync(name(key), OPTIONS).catch(() => {});
  },
};
