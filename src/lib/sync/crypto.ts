/**
 * End-to-end encryption for synced data.
 *
 * Every household has one random 256-bit data key. Each synced record is encrypted with it
 * (AES-256-GCM) on the device before upload, so the server only ever stores ciphertext.
 * The record's place (household, collection, id) is bound in as associated data, so the
 * server can't swap one record's ciphertext for another's.
 *
 * The data key itself is stored on the server only "wrapped": encrypted with a key derived
 * from the person's sync password (or a partner invite code) with Argon2id. Pure JS
 * (@noble), so it runs the same in Expo Go, store builds and the browser.
 */
import { gcm } from '@noble/ciphers/aes.js';
import { argon2id } from '@noble/hashes/argon2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

export type RandomFn = (n: number) => Uint8Array;

let random: RandomFn = (n) => {
  const out = new Uint8Array(n);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (!c?.getRandomValues) throw new Error('No secure random number generator available');
  c.getRandomValues(out);
  return out;
};

/** Swap the random source (the app uses expo-crypto on phones; tests can make it deterministic). */
export function setRandom(fn: RandomFn) {
  random = fn;
}
export const randomBytes = (n: number) => random(n);

// ---------- base64 (no Buffer/atob dependency, works on Hermes) ----------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function toB64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (b === undefined ? '=' : B64[(n >> 6) & 63]) + (c === undefined ? '=' : B64[n & 63]);
  }
  return out;
}
export function fromB64(s: string): Uint8Array {
  const clean = s.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0, acc = 0, j = 0;
  for (const ch of clean) {
    acc = (acc << 6) | B64.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[j++] = (acc >> bits) & 255;
    }
  }
  return out.subarray(0, j);
}

// ---------- UTF-8 (written out: not every JS engine the app runs on has TextDecoder) ----------
export function utf8ToBytes(s: string): Uint8Array {
  const out: number[] = [];
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
  }
  return Uint8Array.from(out);
}

export function utf8Decode(b: Uint8Array): string {
  let out = '';
  for (let i = 0; i < b.length; ) {
    const x = b[i++];
    let cp: number;
    if (x < 0x80) cp = x;
    else if (x < 0xe0) cp = ((x & 31) << 6) | (b[i++] & 63);
    else if (x < 0xf0) cp = ((x & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    else cp = ((x & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    out += String.fromCodePoint(cp);
  }
  return out;
}

// ---------- record encryption ----------
const NONCE = 12;

/** Encrypt bytes with the data key. Output: base64 of version(1) | nonce(12) | ciphertext+tag. */
export function seal(key: Uint8Array, plaintext: Uint8Array, aad: string): string {
  const nonce = randomBytes(NONCE);
  const ct = gcm(key, nonce, utf8ToBytes(aad)).encrypt(plaintext);
  const out = new Uint8Array(1 + NONCE + ct.length);
  out[0] = 1;
  out.set(nonce, 1);
  out.set(ct, 1 + NONCE);
  return toB64(out);
}

/** Decrypt what `seal` made. Throws if the key, the place (aad) or the bytes are wrong. */
export function open(key: Uint8Array, sealed: string, aad: string): Uint8Array {
  const raw = fromB64(sealed);
  if (raw[0] !== 1 || raw.length < 1 + NONCE + 16) throw new Error('Unknown or damaged encrypted record');
  return gcm(key, raw.subarray(1, 1 + NONCE), utf8ToBytes(aad)).decrypt(raw.subarray(1 + NONCE));
}

export const recordAad = (household: string, collection: string, id: string) => `autonomo+/v1/${household}/${collection}/${id}`;

export function sealJson(key: Uint8Array, value: unknown, aad: string): string {
  return seal(key, utf8ToBytes(JSON.stringify(value)), aad);
}
export function openJson<T = unknown>(key: Uint8Array, sealed: string, aad: string): T {
  return JSON.parse(utf8Decode(open(key, sealed, aad))) as T;
}

// ---------- key wrapping ----------
/** Argon2id settings: OWASP's 19 MiB / 2 passes / 1 lane. Stored with each wrapped key so they can be raised later. */
export type KdfParams = { alg: 'argon2id'; m: number; t: number; p: number; salt: string };
export const DEFAULT_KDF = { alg: 'argon2id' as const, m: 19456, t: 2, p: 1 };

/** A data key encrypted under a password- or code-derived key. Safe to store on the server. */
export type WrappedKey = { v: 1; kdf: KdfParams; box: string };

export function deriveKey(secret: string, kdf: KdfParams): Uint8Array {
  return argon2id(utf8ToBytes(secret.normalize('NFKC')), fromB64(kdf.salt), { t: kdf.t, m: kdf.m, p: kdf.p, dkLen: 32 });
}

export const newDataKey = () => randomBytes(32);

export function wrapKey(dataKey: Uint8Array, secret: string, params: Omit<KdfParams, 'salt'> = DEFAULT_KDF): WrappedKey {
  const kdf: KdfParams = { ...params, salt: toB64(randomBytes(16)) };
  return { v: 1, kdf, box: seal(deriveKey(secret, kdf), dataKey, 'autonomo+/v1/key') };
}

/** Returns the data key, or null when the password/code is wrong. */
export function unwrapKey(wrapped: WrappedKey, secret: string): Uint8Array | null {
  try {
    const key = open(deriveKey(secret, wrapped.kdf), wrapped.box, 'autonomo+/v1/key');
    return key.length === 32 ? key : null;
  } catch {
    return null;
  }
}

// ---------- invite codes ----------
// Crockford base32 without look-alikes: 20 characters = 100 bits, shown as XXXXX-XXXXX-XXXXX-XXXXX.
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function newInviteCode(): string {
  const bytes = randomBytes(20);
  let s = '';
  for (const b of bytes) s += CODE_ALPHABET[b & 31];
  return s.match(/.{5}/g)!.join('-');
}

/** Upper-case, drop spaces/dashes and fix look-alike letters, so typed codes match. */
export function normalizeInviteCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/U/g, 'V');
}

/** The server finds an invite by this hash; the code itself never leaves the two devices. */
export const inviteLookup = (code: string) => bytesToHex(sha256(utf8ToBytes('autonomo+/invite/' + normalizeInviteCode(code))));

export const hashHex = (s: string) => bytesToHex(sha256(utf8ToBytes(s)));
