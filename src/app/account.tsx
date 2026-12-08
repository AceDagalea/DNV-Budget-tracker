import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Platform, Share, View } from 'react-native';

import { passwordProblem } from '../lib/sync/account';
import { friendlyError } from '../lib/sync/supabase';
import { useBudget } from '../state/BudgetContext';
import { useSync } from '../state/SyncContext';
import { Choice, Field, TextField } from '../ui/fields';
import { Card, IconButton, OutlineButton, PrimaryButton, Screen, T, ToggleRow, softBox } from '../ui/kit';
import { useToast } from '../ui/Toast';
import { taxText, useTheme } from '../ui/theme';

const isWeb = Platform.OS === 'web';

/** Account, sync password and partner invites. */
export default function AccountScreen() {
  const { status } = useSync();
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconButton icon="chevronLeft" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))} />
        <T v="title">Account & sync</T>
      </View>
      {status.kind === 'unconfigured' && <Unconfigured />}
      {status.kind === 'signedOut' && <SignIn />}
      {status.kind === 'noHousehold' && <Setup email={status.email} />}
      {status.kind === 'locked' && <Unlock email={status.email} />}
      {status.kind === 'ready' && <Ready />}
      <Privacy />
    </Screen>
  );
}

/** Wraps an async action with a busy flag and a plain-language error. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

function Status({ busy, error, busyText }: { busy: boolean; error: string | null; busyText?: string }) {
  const { c } = useTheme();
  if (busy)
    return (
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <ActivityIndicator color={c.accent} />
        <T v="sub">{busyText ?? 'Working…'}</T>
      </View>
    );
  return error ? <T v="sub" color={c.danger}>{error}</T> : null;
}

function Unconfigured() {
  const { c } = useTheme();
  return (
    <View style={softBox(c, c.taxSoft)}>
      <T v="bold">Sync isn’t switched on in this copy of the app</T>
      <T v="sub">
        It needs the app’s cloud project (Supabase, in Frankfurt). Once its address and public key are added as
        EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY, you can sign in here. See supabase/README.md.
      </T>
    </View>
  );
}

function SignIn() {
  const { account, refresh } = useSync();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [remember, setRemember] = useState(!isWeb);
  const [consent, setConsent] = useState(false);
  const { busy, error, setError, run } = useAction();
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  return (
    <Card style={{ gap: 12 }}>
      <T v="h3">Sign in or create an account</T>
      <T v="sub">
        Use the app on your phone, your partner’s phone and the web, with the same data. We email you a 6-digit code: no password to
        remember for signing in.
      </T>
      <Field label="Email">
        <TextField value={email} onChangeText={setEmail} label="Email" plain keyboardType="email-address" placeholder="you@example.com" />
      </Field>
      {sent && (
        <Field label="Code from the email" help={`Sent to ${email.trim()}. Check spam if it’s not there in a minute.`}>
          <TextField value={code} onChangeText={setCode} label="Code" plain keyboardType="number-pad" placeholder="123456" />
        </Field>
      )}
      {!sent && (
        <Choice
          options={[{ value: 'yes', label: 'I’ve read how my data is kept (below)' }]}
          value={consent ? 'yes' : undefined}
          onChange={() => setConsent(!consent)}
        />
      )}
      {isWeb && (
        <ToggleRow
          title="Remember this browser"
          sub="Only on your own computer. Otherwise you sign in again when the tab closes."
          value={remember}
          onChange={setRemember}
        />
      )}
      <Status busy={busy} error={error} />
      {!sent ? (
        <PrimaryButton
          label="Email me a code"
          onPress={() => {
            if (!validEmail) return setError('Enter your email address.');
            if (!consent) return setError('Please confirm you’ve read how your data is kept.');
            run(async () => {
              await account.sendCode(email);
              setSent(true);
            });
          }}
        />
      ) : (
        <>
          <PrimaryButton
            label="Sign in"
            onPress={() =>
              run(async () => {
                await account.verifyCode(email, code, remember);
                refresh();
              })
            }
          />
          <PrimaryButton ghost label="Send a new code" onPress={() => run(() => account.sendCode(email))} />
        </>
      )}
    </Card>
  );
}

function PasswordFields({ pw, setPw, pw2, setPw2 }: { pw: string; setPw: (s: string) => void; pw2: string; setPw2: (s: string) => void }) {
  return (
    <>
      <Field
        label="Sync password"
        help="Your data is locked with this before it leaves the device. We never see it and can’t reset it, so write it down somewhere safe."
      >
        <TextField value={pw} onChangeText={setPw} label="Sync password" secure placeholder="At least 10 characters" />
      </Field>
      <Field label="Type it again">
        <TextField value={pw2} onChangeText={setPw2} label="Sync password again" secure />
      </Field>
    </>
  );
}

const checkPasswords = (pw: string, pw2: string) => passwordProblem(pw) ?? (pw !== pw2 ? 'The two passwords don’t match.' : null);

/** Whether this device has budget data worth asking about before taking the cloud copy. */
function useHasLocalData() {
  const { data } = useBudget();
  return Object.values(data.months).some((m) => m.incomes.length + m.expenses.length + m.oneOffs.length > 0);
}

function Setup({ email }: { email: string }) {
  const { account, start } = useSync();
  const toast = useToast();
  const hasLocal = useHasLocalData();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [code, setCode] = useState('');
  const [keep, setKeep] = useState<'replace' | 'merge'>('replace');
  const { busy, error, setError, run } = useAction();

  return (
    <Card style={{ gap: 12 }}>
      <T v="sub">Signed in as {email}</T>
      <Choice
        options={[
          { value: 'create', label: 'Start syncing my budget' },
          { value: 'join', label: 'Join my partner' },
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === 'create' ? (
        <T v="sub">This device’s budget becomes your cloud copy. Afterwards you can invite your partner and sign in on the web.</T>
      ) : (
        <>
          <T v="sub">Ask your partner for an invite code: Settings › Account & sync › Invite partner on their app.</T>
          <Field label="Invite code">
            <TextField value={code} onChangeText={setCode} label="Invite code" plain placeholder="XXXXX-XXXXX-XXXXX-XXXXX" />
          </Field>
          {hasLocal && (
            <Field label="This device already has a budget">
              <Choice
                options={[
                  { value: 'replace', label: 'Use the shared one' },
                  { value: 'merge', label: 'Combine both' },
                ]}
                value={keep}
                onChange={setKeep}
              />
            </Field>
          )}
        </>
      )}
      <PasswordFields pw={pw} setPw={setPw} pw2={pw2} setPw2={setPw2} />
      <Status busy={busy} error={error} busyText="Locking your data… this takes a few seconds" />
      <PrimaryButton
        label={mode === 'create' ? 'Start syncing' : 'Join'}
        onPress={() => {
          const problem = checkPasswords(pw, pw2);
          if (problem) return setError(problem);
          run(async () => {
            if (mode === 'create') {
              await account.createHousehold(pw);
              await start('merge');
            } else {
              await account.join(code, pw);
              await start(hasLocal ? keep : 'replace');
              toast('You’re in. Your shared budget is on this device.');
              router.replace('/');
            }
          });
        }}
      />
    </Card>
  );
}

function Unlock({ email }: { email: string }) {
  const { account, start, refresh } = useSync();
  const toast = useToast();
  const hasLocal = useHasLocalData();
  const [pw, setPw] = useState('');
  const [keep, setKeep] = useState<'replace' | 'merge'>('replace');
  const { busy, error, setError, run } = useAction();
  return (
    <Card style={{ gap: 12 }}>
      <T v="h3">Unlock your budget on this device</T>
      <T v="sub">Signed in as {email}. Enter the sync password you chose when you started syncing.</T>
      <Field label="Sync password">
        <TextField value={pw} onChangeText={setPw} label="Sync password" secure />
      </Field>
      {hasLocal && (
        <Field label="This device already has a budget">
          <Choice
            options={[
              { value: 'replace', label: 'Use the cloud one' },
              { value: 'merge', label: 'Combine both' },
            ]}
            value={keep}
            onChange={setKeep}
          />
        </Field>
      )}
      <Status busy={busy} error={error} busyText="Unlocking… this takes a few seconds" />
      <PrimaryButton
        label="Unlock"
        onPress={() =>
          run(async () => {
            if (!(await account.unlock(pw))) return setError('That password doesn’t open this budget.');
            await start(hasLocal ? keep : 'replace');
            toast('Unlocked. Your budget is up to date.');
            router.replace('/');
          })
        }
      />
      <T v="sub">
        Forgot it? Open the app on a device that’s still unlocked (yours or your partner’s) and choose “Change sync password”, or ask your
        partner for a new invite.
      </T>
      <PrimaryButton
        ghost
        label="Sign out"
        onPress={() =>
          run(async () => {
            await account.signOut();
            refresh();
          })
        }
      />
    </Card>
  );
}

function ago(d: Date | null): string {
  if (!d) return 'not yet';
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 10) return 'just now';
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return d.toLocaleString();
}

function Ready() {
  const { c } = useTheme();
  const toast = useToast();
  const { account, status, syncing, lastSynced, error: syncError, pending, syncNow, refresh } = useSync();
  const [members, setMembers] = useState<number | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [confirm, setConfirm] = useState<'leave' | 'delete' | null>(null);
  const { busy, error, setError, run } = useAction();
  const [, tick] = useState(0);

  useEffect(() => {
    account.memberCount().then(setMembers).catch(() => {});
    const t = setInterval(() => tick((n) => n + 1), 10_000);
    return () => clearInterval(t);
  }, [account]);
  if (status.kind !== 'ready') return null;

  return (
    <>
      <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: syncError ? c.danger : c.save }} />
          <T v="bold" style={{ flex: 1 }}>
            {syncError ? 'Not synced' : syncing ? 'Syncing…' : 'Synced'}
          </T>
          <T v="sub">{ago(lastSynced)}</T>
        </View>
        <T v="sub">
          {status.email} · {members === 2 ? 'Shared with your partner' : 'Just you so far'}
          {pending ? ` · ${pending} change${pending === 1 ? '' : 's'} waiting to upload` : ''}
        </T>
        {syncError && <T v="sub" color={c.danger}>{syncError}</T>}
        <OutlineButton label="Sync now" onPress={() => syncNow()} />
      </Card>

      {members !== null && members < 2 && (
        <Card style={{ gap: 10 }}>
          <T v="h3">Invite your partner</T>
          <T v="sub">
            They install Autónomo+ (or open the web app), sign in with their own email and enter this code. It works once and lasts 7 days.
          </T>
          {inviteCode ? (
            <>
              <View style={softBox(c, c.accentSoft)}>
                <T v="big" selectable style={{ fontSize: 22, letterSpacing: 1, textAlign: 'center' }}>
                  {inviteCode}
                </T>
              </View>
              <T v="sub" color={taxText(c)}>
                This code unlocks your budget. Send it only to your partner, ideally in person or by a private message.
              </T>
              <OutlineButton
                label="Share code"
                onPress={() => Share.share({ message: `Join my Autónomo+ budget with this code: ${inviteCode}` }).catch(() => {})}
              />
            </>
          ) : (
            <PrimaryButton label="Make an invite code" onPress={() => run(async () => setInviteCode(await account.invite()))} />
          )}
        </Card>
      )}

      <Card style={{ gap: 10 }}>
        <T v="h3">Sync password</T>
        {changing ? (
          <>
            <PasswordFields pw={pw} setPw={setPw} pw2={pw2} setPw2={setPw2} />
            <PrimaryButton
              label="Save new password"
              onPress={() => {
                const problem = checkPasswords(pw, pw2);
                if (problem) return setError(problem);
                run(async () => {
                  await account.changePassword(pw);
                  setChanging(false);
                  setPw('');
                  setPw2('');
                  toast('Sync password changed');
                });
              }}
            />
          </>
        ) : (
          <OutlineButton label="Change sync password" onPress={() => setChanging(true)} />
        )}
      </Card>

      <Status busy={busy} error={error} />

      <Card style={{ gap: 4 }}>
        <PrimaryButton
          ghost
          label="Sign out on this device"
          onPress={() =>
            run(async () => {
              await account.signOut();
              refresh();
              toast('Signed out. Your data is still on this device.');
            })
          }
        />
        <PrimaryButton
          ghost
          label={confirm === 'leave' ? 'Tap again: stop sharing this budget' : 'Leave the shared budget'}
          onPress={() => {
            if (confirm !== 'leave') return setConfirm('leave');
            run(async () => {
              await account.leave();
              refresh();
              setConfirm(null);
            });
          }}
        />
        <PrimaryButton
          ghost
          label={confirm === 'delete' ? 'Tap again: delete my account and cloud data' : 'Delete my account'}
          onPress={() => {
            if (confirm !== 'delete') return setConfirm('delete');
            run(async () => {
              await account.deleteAccount();
              refresh();
              toast('Account deleted. Data on this device was kept.');
            });
          }}
        />
      </Card>
    </>
  );
}

function Privacy() {
  const { c } = useTheme();
  return (
    <View style={[softBox(c, c.card), { gap: 6 }]}>
      <T v="label">How your data is kept</T>
      <Bullet>Your budget is encrypted on your device with your sync password before it is uploaded. We can’t read it.</Bullet>
      <Bullet>The encrypted copy is stored in the EU (Frankfurt, Germany) by Supabase, our hosting provider.</Bullet>
      <Bullet>Your email is used only to sign you in. No ads, no selling data, no bank access.</Bullet>
      <Bullet>Delete your account any time here; the cloud copy is deleted with it. Data on your devices stays until you delete it.</Bullet>
    </View>
  );
}

function Bullet({ children }: { children: ReactNode }) {
  return <T v="sub">• {children}</T>;
}
