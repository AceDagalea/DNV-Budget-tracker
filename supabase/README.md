# Accounts, sync and the web app

Autónomo+ works fully offline on each device. Sync is optional: sign in on the phone, your
partner's phone and the web app, and they all show the same budget.

## How it protects the data
- **Encrypted on the device.** Each record (a month, an expense, an invoice…) is encrypted with
  AES-256-GCM before upload, with a random key that belongs to the household. The server stores
  ciphertext only, and each ciphertext is bound to its place so it can't be swapped.
- **Sync password.** The household key is stored on the server only "wrapped" with a key derived
  from each person's sync password (Argon2id, 19 MiB, 2 passes). Neither we nor Supabase can open it.
  A forgotten password can be replaced from any device that is still unlocked.
- **Sign-in by email code** (Supabase Auth). No sign-in password to leak.
- **Row Level Security**: a signed-in person can only read their own household; all writes go
  through checked functions; at most two people per household; invite codes work once, for 7 days,
  and the server only sees a SHA-256 of them.
- **EU only**: create the project in Frankfurt (eu-central-1).
- **GDPR**: "Delete my account" erases the account and (for the last member) every cloud record.
- **Veri*factu billing records** (`billingLog`) are append-only on the device and on the server.

## Set up the Supabase project (once, about 10 minutes, free)
1. Go to supabase.com and sign up (signing in with GitHub is easiest).
2. **New project**: name `autonomo-plus`, a strong database password (save it in your password
   manager), region **Central EU (Frankfurt)**, Free plan.
3. **SQL Editor › New query**: paste all of `supabase/migrations/20261208000000_sync.sql`, click **Run**.
   It should say "Success. No rows returned".
4. **Authentication › Sign In / Providers › Email**: keep Email on and "Confirm email" on.
   Set the email OTP length to 6 if it isn't.
5. **Authentication › Emails › Templates**: in both **Magic link** and **Confirm signup**, make the
   message show the code, e.g. `Your Autónomo+ code is {{ .Token }}`. (The app asks for the code;
   it doesn't use the link.)
6. **Project Settings › API** (or **API Keys**): copy the **Project URL** and the **anon / publishable**
   key. Never copy the `service_role` / secret key into the app.
7. In the project folder, copy `.env.example` to `.env.local` and paste the two values.
8. Restart `npx.cmd expo start --go` (phone) or `npx.cmd expo start --web` (browser), then open
   **Settings › Account & sync**.

The free plan pauses a project after a week with no use (un-pause it from the dashboard), and its
built-in email sender only sends a few emails an hour: fine for the two of you. Before a public
release: the Pro plan (about $25/month), and a custom SMTP sender under Authentication › Emails.

## Put the web app online
`npm run build:web` makes a static site in `dist/` (with the values from `.env.local` built in).
Any static host works; Cloudflare Pages is free: Workers & Pages › Create › Pages › upload `dist/`.
`public/_headers` adds security headers there.

## Tests
- `npm test` — encryption, record mapping and the sync engine (offline, conflicts, deletions).
- `npm run test:sql` — the migration on a local Postgres (needs `psql`, `createdb`), including the
  security rules: strangers can't read or write, invites work once, accounts are deleted fully.
- `npm run build:web`, `node e2e/serve.js dist 8090`, then `npm run test:web` — the whole flow in
  Chromium against a mock Supabase: Ian syncs on the web, Ana joins on her phone, Ian unlocks a
  second computer. Build with `EXPO_PUBLIC_SUPABASE_URL=https://demo.supabase.co` for this.
