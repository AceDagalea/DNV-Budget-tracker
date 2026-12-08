import { randomBytes as nodeRandom } from 'crypto';

import {
  fromB64, inviteLookup, utf8Decode, utf8ToBytes, newDataKey, newInviteCode, normalizeInviteCode, openJson, recordAad, sealJson, setRandom, toB64, unwrapKey, wrapKey,
} from '../crypto';

setRandom((n) => new Uint8Array(nodeRandom(n)));
const FAST = { alg: 'argon2id' as const, m: 256, t: 1, p: 1 };

describe('sync crypto', () => {
  it('base64 round-trips every length', () => {
    for (let n = 0; n < 40; n++) {
      const b = new Uint8Array(nodeRandom(n));
      expect(toB64(b)).toBe(Buffer.from(b).toString('base64'));
      expect([...fromB64(toB64(b))]).toEqual([...b]);
    }
  });

  it('encodes UTF-8 like the platform does', () => {
    const text = 'Señora Muñoz · 12,50 € · 日本 · 😀';
    expect([...utf8ToBytes(text)]).toEqual([...Buffer.from(text, 'utf8')]);
    expect(utf8Decode(utf8ToBytes(text))).toBe(text);
  });

  it('seals records and refuses them in another place or with another key', () => {
    const key = newDataKey();
    const box = sealJson(key, { name: 'Rent', amount: 90000 }, recordAad('h', 'item', '1'));
    expect(box).not.toContain('Rent');
    expect(openJson(key, box, recordAad('h', 'item', '1'))).toEqual({ name: 'Rent', amount: 90000 });
    expect(() => openJson(key, box, recordAad('h', 'item', '2'))).toThrow();
    expect(() => openJson(newDataKey(), box, recordAad('h', 'item', '1'))).toThrow();
  });

  it('wraps the data key with a password', () => {
    const key = newDataKey();
    const w = wrapKey(key, 'correct horse battery', FAST);
    expect([...unwrapKey(w, 'correct horse battery')!]).toEqual([...key]);
    expect(unwrapKey(w, 'wrong')).toBeNull();
  });

  it('uses the real Argon2id settings by default', () => {
    expect(wrapKey(newDataKey(), 'x').kdf).toMatchObject({ alg: 'argon2id', m: 19456, t: 2, p: 1 });
  });

  it('makes invite codes that survive retyping', () => {
    const code = newInviteCode();
    expect(code).toMatch(/^[0-9A-Z]{5}(-[0-9A-Z]{5}){3}$/);
    expect(inviteLookup(code.toLowerCase().replace(/-/g, ' '))).toBe(inviteLookup(code));
    expect(normalizeInviteCode('o1l-i')).toBe('0111');
  });
});
