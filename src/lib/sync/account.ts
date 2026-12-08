/**
 * Accounts, the household's encryption key and the sync engine, tied together.
 * Screens use this through state/SyncContext.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getRandomValues } from 'expo-crypto';

import { tr } from '../../i18n';
import type { BudgetData } from '../budget';
import {
  fromB64, inviteLookup, newDataKey, newInviteCode, normalizeInviteCode, randomBytes, setRandom, toB64, unwrapKey, wrapKey,
} from './crypto';
import { Changes, SyncEngine, SyncState, newSyncState } from './engine';
import { secrets } from './secrets';
import { Session, SupabaseClient, SupabaseConfig, supabaseConfig } from './supabase';

// Phones and browsers: the system's secure random generator.
setRandom((n) => getRandomValues(new Uint8Array(n)));

export type SyncStatus =
  | { kind: 'unconfigured' }
  | { kind: 'signedOut' }
  | { kind: 'noHousehold'; email: string }
  | { kind: 'locked'; email: string; household: string }
  | { kind: 'ready'; email: string; household: string; role: 'owner' | 'member' };

const STATE_KEY = 'autonomo-plus/sync-state/v1';
const DEVICE_KEY = 'autonomo-plus/device-id';
const SESSION = 'session';
const DATA_KEY = 'data-key';

/** Minimum sync password length. The password protects the data key against the server itself. */
export const MIN_PASSWORD = 10;

export function passwordProblem(pw: string): string | null {
  if (pw.length < MIN_PASSWORD) return tr('Use at least {n} characters. A short sentence works well.', { n: MIN_PASSWORD });
  if (/^(.)\1+$/.test(pw) || /^(0123456789|1234567890|password|contraseña)/i.test(pw)) return tr('That one is too easy to guess.');
  return null;
}

/** Let the screen draw its "working…" state before the slow key derivation blocks the JS thread. */
const yieldToUi = () => new Promise((r) => setTimeout(r, 30));

export class SyncAccount {
  readonly client: SupabaseClient | null;
  status: SyncStatus = { kind: 'signedOut' };
  engine: SyncEngine | null = null;
  private dataKey: Uint8Array | null = null;
  private remember = true;

  constructor(config: SupabaseConfig | null = supabaseConfig()) {
    this.client = config ? new SupabaseClient(config) : null;
    if (!this.client) this.status = { kind: 'unconfigured' };
    else
      this.client.onSession = (s) => {
        if (s) secrets.set(SESSION, JSON.stringify(s), this.remember).catch(() => {});
        else secrets.remove(SESSION).catch(() => {});
      };
  }

  private need(): SupabaseClient {
    if (!this.client) throw new Error(tr('Sync isn’t set up in this build of the app.'));
    return this.client;
  }

  /** Load the saved session and key. Works offline: the last known household is used until the server answers. */
  async restore(): Promise<SyncStatus> {
    if (!this.client) return this.status;
    const raw = await secrets.get(SESSION);
    if (!raw) return (this.status = { kind: 'signedOut' });
    this.client.session = JSON.parse(raw) as Session;
    const savedKey = await secrets.get(DATA_KEY);
    const savedState = await AsyncStorage.getItem(STATE_KEY);
    if (savedKey && savedState) {
      const { household, key } = JSON.parse(savedKey) as { household: string; key: string };
      const state = JSON.parse(savedState) as SyncState;
      if (state.household === household) {
        this.useKey(household, fromB64(key), state);
        return (this.status = { kind: 'ready', email: this.client.session.email, household, role: 'member' });
      }
    }
    return this.refreshHousehold();
  }

  /** Ask the server which household this account is in and whether this device can open it. */
  async refreshHousehold(): Promise<SyncStatus> {
    const client = this.need();
    const email = client.session?.email ?? '';
    const rows = await client.myHouseholds();
    if (!rows.length) {
      await this.forgetKey();
      return (this.status = { kind: 'noHousehold', email });
    }
    const { household_id: household, role } = rows[0];
    if (this.engine && this.engine.state.household === household) return (this.status = { kind: 'ready', email, household, role });
    await this.forgetKey();
    return (this.status = { kind: 'locked', email, household });
  }

  sendCode = (email: string) => this.need().sendCode(email);

  async verifyCode(email: string, code: string, remember = true): Promise<SyncStatus> {
    this.remember = remember;
    await this.need().verifyCode(email, code);
    return this.refreshHousehold();
  }

  private async deviceId(): Promise<string> {
    let id = await AsyncStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = toB64(randomBytes(9)).replace(/[+/=]/g, 'x');
      await AsyncStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  }

  private useKey(household: string, key: Uint8Array, state: SyncState) {
    this.dataKey = key;
    this.engine = new SyncEngine(state, key, this.need().transport());
  }

  private async keep(household: string, key: Uint8Array) {
    await secrets.set(DATA_KEY, JSON.stringify({ household, key: toB64(key) }), this.remember);
    const state = newSyncState(household, await this.deviceId());
    this.useKey(household, key, state);
    await this.saveState();
  }

  async saveState() {
    if (this.engine) await AsyncStorage.setItem(STATE_KEY, JSON.stringify(this.engine.state));
  }

  private async forgetKey() {
    this.engine = null;
    this.dataKey = null;
    await secrets.remove(DATA_KEY);
    await AsyncStorage.removeItem(STATE_KEY);
  }

  /** Start a new shared budget in the cloud with this device's data. */
  async createHousehold(password: string): Promise<SyncStatus> {
    const problem = passwordProblem(password);
    if (problem) throw new Error(problem);
    const client = this.need();
    await yieldToUi();
    const key = newDataKey();
    const household = await client.createHousehold(wrapKey(key, password));
    await this.keep(household, key);
    return (this.status = { kind: 'ready', email: client.session!.email, household, role: 'owner' });
  }

  /** Open the household on this device with the sync password. Returns false if the password is wrong. */
  async unlock(password: string): Promise<boolean> {
    const client = this.need();
    if (this.status.kind !== 'locked') return false;
    const household = this.status.household;
    const slot = await client.myKeySlot(household);
    if (!slot) throw new Error(tr('No key found for this account. Ask your partner for a new invite.'));
    await yieldToUi();
    const key = unwrapKey(slot, password);
    if (!key) return false;
    await this.keep(household, key);
    this.status = { kind: 'ready', email: client.session!.email, household, role: 'member' };
    return true;
  }

  /** Join a partner's household with their invite code, and choose your own sync password. */
  async join(code: string, password: string): Promise<SyncStatus> {
    const problem = passwordProblem(password);
    if (problem) throw new Error(problem);
    const client = this.need();
    const invite = await client.acceptInvite(inviteLookup(code));
    await yieldToUi();
    const key = unwrapKey(invite.wrapped, normalizeInviteCode(code));
    if (!key) throw new Error(tr('That invite code doesn’t match. Check it and try again.'));
    await client.setKeySlot(invite.household_id, wrapKey(key, password));
    await this.keep(invite.household_id, key);
    return (this.status = { kind: 'ready', email: client.session!.email, household: invite.household_id, role: 'member' });
  }

  /** Make a one-time invite code for a partner (valid 7 days). */
  async invite(): Promise<string> {
    const client = this.need();
    if (this.status.kind !== 'ready' || !this.dataKey) throw new Error(tr('Unlock sync first.'));
    const code = newInviteCode();
    await yieldToUi();
    await client.createInvite(this.status.household, inviteLookup(code), wrapKey(this.dataKey, normalizeInviteCode(code)));
    return code;
  }

  async changePassword(password: string): Promise<void> {
    const problem = passwordProblem(password);
    if (problem) throw new Error(problem);
    if (this.status.kind !== 'ready' || !this.dataKey) throw new Error(tr('Unlock sync first.'));
    await yieldToUi();
    await this.need().setKeySlot(this.status.household, wrapKey(this.dataKey, password));
  }

  async memberCount(): Promise<number> {
    return this.status.kind === 'ready' ? this.need().memberCount(this.status.household) : 0;
  }

  /** Sign out on this device. The data stays on the device and in the cloud. */
  async signOut(): Promise<void> {
    await this.client?.signOut();
    await this.forgetKey();
    this.status = this.client ? { kind: 'signedOut' } : { kind: 'unconfigured' };
  }

  /** Leave the shared budget; the last person to leave deletes it from the cloud. */
  async leave(): Promise<void> {
    if (this.status.kind === 'ready' || this.status.kind === 'locked') await this.need().leaveHousehold(this.status.household);
    await this.forgetKey();
    await this.refreshHousehold();
  }

  /** Delete the account and its cloud data (GDPR art. 17). Data on this device stays. */
  async deleteAccount(): Promise<void> {
    await this.need().deleteAccount();
    await this.forgetKey();
    this.status = { kind: 'signedOut' };
  }

  // ---------- sync ----------
  noteLocal(data: BudgetData) {
    this.engine?.noteLocal(data);
  }
  async pull(): Promise<Changes> {
    if (!this.engine) return new Map();
    const changes = await this.engine.pull();
    await this.saveState();
    return changes;
  }
  async push(): Promise<number> {
    if (!this.engine) return 0;
    const n = await this.engine.push();
    await this.saveState();
    return n;
  }
}
