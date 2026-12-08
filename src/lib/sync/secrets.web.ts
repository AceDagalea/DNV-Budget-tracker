/**
 * Browser version of ./secrets. A browser has no keychain, so:
 * - "remember this browser" keeps the item in localStorage (stays until you sign out);
 * - otherwise it goes in sessionStorage and is gone when the tab closes.
 * Use "remember" only on your own computer.
 */
const name = (key: string) => `autonomo-plus.${key}`;
const stores = () => [globalThis.sessionStorage, globalThis.localStorage].filter(Boolean) as Storage[];

export const secrets = {
  async get(key: string): Promise<string | null> {
    for (const s of stores()) {
      const v = s.getItem(name(key));
      if (v !== null) return v;
    }
    return null;
  },
  async set(key: string, value: string, remember = true): Promise<void> {
    for (const s of stores()) s.removeItem(name(key));
    (remember ? globalThis.localStorage : globalThis.sessionStorage)?.setItem(name(key), value);
  },
  async remove(key: string): Promise<void> {
    for (const s of stores()) s.removeItem(name(key));
  },
};
