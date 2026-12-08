/**
 * A small Supabase client: email-code sign-in (GoTrue) and the sync tables/functions
 * (PostgREST). Plain fetch, no SDK, so it behaves the same on phones and in the browser.
 *
 * The URL and publishable ("anon") key are public by design: they identify the project,
 * and Row Level Security on the server decides what each signed-in person can touch.
 * They come from EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY at build time.
 */
import { tr } from '../../i18n';
import type { WrappedKey } from './crypto';
import type { PushRow, RemoteRow, SyncTransport } from './engine';

export type SupabaseConfig = { url: string; anonKey: string };

export type Session = {
  accessToken: string;
  refreshToken: string;
  /** ms since epoch */
  expiresAt: number;
  userId: string;
  email: string;
};

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

export function supabaseConfig(
  // Written out in full so Expo can put the values into the app at build time.
  env: Record<string, string | undefined> = {
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  },
): SupabaseConfig | null {
  const url = env.EXPO_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, '');
  const anonKey = env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey || !/^https:\/\/[^/]+$/.test(url)) return null;
  return { url, anonKey };
}

type Fetch = typeof fetch;

async function readError(res: Response): Promise<ApiError> {
  let body: Record<string, unknown> = {};
  try {
    body = await res.json();
  } catch {
    // not JSON
  }
  const msg = String(body.msg ?? body.message ?? body.error_description ?? body.error ?? `HTTP ${res.status}`);
  return new ApiError(msg, res.status, (body.error_code ?? body.code) as string | undefined);
}

function toSession(body: {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: { id: string; email?: string };
}, now: number): Session {
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    expiresAt: now + body.expires_in * 1000,
    userId: body.user.id,
    email: body.user.email ?? '',
  };
}

export class SupabaseClient {
  session: Session | null = null;
  /** Called whenever the session changes (sign-in, refresh, sign-out) so it can be saved. */
  onSession: (s: Session | null) => void = () => {};
  private refreshing: Promise<void> | null = null;

  constructor(
    public config: SupabaseConfig,
    private fetchFn: Fetch = (...a) => fetch(...a),
    private now: () => number = Date.now,
  ) {}

  private headers(auth = true): Record<string, string> {
    const h: Record<string, string> = { apikey: this.config.anonKey, 'Content-Type': 'application/json' };
    h.Authorization = `Bearer ${auth && this.session ? this.session.accessToken : this.config.anonKey}`;
    return h;
  }

  private setSession(s: Session | null) {
    this.session = s;
    this.onSession(s);
  }

  // ---------- auth ----------
  /** Email a 6-digit sign-in code (also creates the account on first use). */
  async sendCode(email: string): Promise<void> {
    const res = await this.fetchFn(`${this.config.url}/auth/v1/otp`, {
      method: 'POST',
      headers: this.headers(false),
      body: JSON.stringify({ email: email.trim().toLowerCase(), create_user: true }),
    });
    if (!res.ok) throw await readError(res);
  }

  async verifyCode(email: string, code: string): Promise<Session> {
    const res = await this.fetchFn(`${this.config.url}/auth/v1/verify`, {
      method: 'POST',
      headers: this.headers(false),
      body: JSON.stringify({ type: 'email', email: email.trim().toLowerCase(), token: code.replace(/\s/g, '') }),
    });
    if (!res.ok) throw await readError(res);
    const s = toSession(await res.json(), this.now());
    this.setSession(s);
    return s;
  }

  private async refresh(): Promise<void> {
    if (!this.session) throw new ApiError('Not signed in', 401);
    const res = await this.fetchFn(`${this.config.url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: this.headers(false),
      body: JSON.stringify({ refresh_token: this.session.refreshToken }),
    });
    if (!res.ok) {
      const err = await readError(res);
      // A refresh token that was revoked or already used means the session is over.
      if (res.status === 400 || res.status === 401) this.setSession(null);
      throw err;
    }
    this.setSession(toSession(await res.json(), this.now()));
  }

  /** Make sure the access token is valid for at least another minute. */
  async ensureFresh(): Promise<void> {
    if (!this.session) throw new ApiError('Not signed in', 401);
    if (this.session.expiresAt - this.now() > 60_000) return;
    this.refreshing ??= this.refresh().finally(() => (this.refreshing = null));
    await this.refreshing;
  }

  async signOut(): Promise<void> {
    if (this.session)
      await this.fetchFn(`${this.config.url}/auth/v1/logout`, { method: 'POST', headers: this.headers() }).catch(() => {});
    this.setSession(null);
  }

  // ---------- data ----------
  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    await this.ensureFresh();
    const res = await this.fetchFn(`${this.config.url}${path}`, { ...init, headers: { ...this.headers(), ...(init.headers as object) } });
    if (!res.ok) throw await readError(res);
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  }

  rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    return this.call<T>(`/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) });
  }

  /** Households the signed-in person belongs to (normally one). */
  async myHouseholds(): Promise<{ household_id: string; role: 'owner' | 'member' }[]> {
    const uid = encodeURIComponent(this.session?.userId ?? '');
    return this.call(`/rest/v1/members?select=household_id,role&user_id=eq.${uid}&order=joined_at.asc`);
  }

  async memberCount(household: string): Promise<number> {
    const rows = await this.call<unknown[]>(`/rest/v1/members?select=user_id&household_id=eq.${encodeURIComponent(household)}`);
    return rows.length;
  }

  async myKeySlot(household: string): Promise<WrappedKey | null> {
    const uid = encodeURIComponent(this.session?.userId ?? '');
    const rows = await this.call<{ wrapped: WrappedKey }[]>(
      `/rest/v1/key_slots?select=wrapped&household_id=eq.${encodeURIComponent(household)}&user_id=eq.${uid}`,
    );
    return rows[0]?.wrapped ?? null;
  }

  createHousehold = (wrapped: WrappedKey) => this.rpc<string>('create_household', { wrapped });
  setKeySlot = (household: string, wrapped: WrappedKey) => this.rpc<void>('set_key_slot', { h: household, wrapped });
  createInvite = (household: string, codeHash: string, wrapped: WrappedKey) =>
    this.rpc<void>('create_invite', { h: household, code_hash: codeHash, wrapped });
  async acceptInvite(codeHash: string): Promise<{ household_id: string; wrapped: WrappedKey }> {
    const rows = await this.rpc<{ household_id: string; wrapped: WrappedKey }[]>('accept_invite', { code_hash: codeHash });
    if (!rows?.[0]) throw new ApiError('invite not valid', 400);
    return rows[0];
  }
  leaveHousehold = (household: string) => this.rpc<void>('leave_household', { h: household });
  async deleteAccount(): Promise<void> {
    await this.rpc<void>('delete_my_account', {});
    this.setSession(null);
  }

  transport(): SyncTransport {
    return {
      pull: (household: string, since: number, limit: number) =>
        this.call<RemoteRow[]>(
          `/rest/v1/records?select=collection,id,rev,client_ts,device,deleted,payload&household_id=eq.${encodeURIComponent(
            household,
          )}&rev=gt.${since}&order=rev.asc&limit=${limit}`,
        ),
      push: async (household: string, rows: PushRow[]) => {
        await this.rpc<number>('push_records', { h: household, rows });
      },
    };
  }
}

/** Plain-language versions of server errors, for the screens. */
export function friendlyError(e: unknown): string {
  const err = e as ApiError;
  const m = String(err?.message ?? e);
  if (/invite not valid/.test(m)) return tr('That invite code isn’t valid any more. Ask for a new one (codes last 7 days and work once).');
  if (/household full/.test(m)) return tr('This budget already has two people in it.');
  if (/otp_expired|expired|invalid.*token|Token has expired/i.test(m)) return tr('That code is wrong or has expired. Ask for a new one.');
  if (err?.status === 429 || /rate limit/i.test(m)) return tr('Too many tries. Wait a minute and try again.');
  if (/Network request failed|Failed to fetch|NetworkError/i.test(m)) return tr('No connection. Your changes are safe on this device and will sync later.');
  if (/Not signed in/.test(m)) return tr('You’re signed out. Sign in again to keep syncing.');
  return m;
}
