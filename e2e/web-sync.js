// End-to-end check of accounts + sync in the web build, against a mock Supabase.
//   EXPO_PUBLIC_SUPABASE_URL=https://demo.supabase.co EXPO_PUBLIC_SUPABASE_ANON_KEY=demo npx expo export --platform web
//   node e2e/serve.js dist 8090 &   then   node e2e/web-sync.js http://localhost:8090 <screenshot dir>
// Ian starts syncing on the web, invites Ana, Ana joins on her phone, Ian opens a second browser.
const { chromium } = require('playwright');
const fs = require('fs');
const assert = require('assert');
const { createMockSupabase } = require('./mockSupabase');

const [base = 'http://localhost:8090', out = '/tmp'] = process.argv.slice(2);
const seed = fs.readFileSync(__dirname + '/seed.json', 'utf8');
const PASSWORD = 'olive tree by the sea';
const mock = createMockSupabase();

async function click(page, text, opts = {}) {
  const el = page.getByText(text, { exact: opts.exact ?? true }).first();
  await el.waitFor({ timeout: opts.timeout ?? 15000 });
  const b = await el.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
}
const wait = (p, ms) => p.waitForTimeout(ms);
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('dnv-budget/v1')));

async function newDevice(browser, viewport, withSeed) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  await mock.attach(ctx, 'demo.supabase.co');
  if (withSeed) await ctx.addInitScript((v) => localStorage.getItem('dnv-budget/v1') || localStorage.setItem('dnv-budget/v1', v), seed);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  return page;
}

async function signIn(page, email) {
  await page.goto(base + '/account');
  await page.getByLabel('Email').fill(email);
  await click(page, 'I’ve read how my data is kept (below)');
  await click(page, 'Email me a code');
  await page.getByLabel('Code').fill('123456');
  await click(page, 'Sign in');
}

(async () => {
  const browser = await chromium.launch();
  const desktop = { width: 1440, height: 900 };
  const phone = { width: 390, height: 844 };

  // 1. Ian, web app on his computer, with his existing budget.
  const ian = await newDevice(browser, desktop, true);
  await signIn(ian, 'ian@example.com');
  await click(ian, 'Start syncing my budget');
  await ian.getByLabel('Sync password', { exact: true }).fill(PASSWORD);
  await ian.getByLabel('Sync password again').fill(PASSWORD);
  await click(ian, 'Start syncing');
  await click(ian, 'Synced', { timeout: 30000 });
  await click(ian, 'Make an invite code');
  const code = (await ian.getByText(/^[0-9A-Z]{5}(-[0-9A-Z]{5}){3}$/).first().textContent({ timeout: 15000 })).trim();
  await wait(ian, 500);
  await ian.screenshot({ path: `${out}/web-account-synced.png` });

  const rows = [...mock.db.records.values()];
  assert(rows.length > 10, 'records uploaded');
  for (const r of rows) assert(!/Rent|Electricity|Ian|Ana/.test(r.payload || ''), 'server sees only ciphertext');
  console.log(`✓ Ian synced ${rows.length} encrypted records; invite ${code}`);

  // 2. Ana, a fresh phone: welcome screen -> sign in -> join with the code.
  const ana = await newDevice(browser, phone, false);
  await ana.goto(base + '/');
  await wait(ana, 1500);
  await ana.screenshot({ path: `${out}/phone-welcome-signin.png` });
  await signIn(ana, 'ana@example.com');
  await click(ana, 'Join my partner');
  await ana.getByLabel('Invite code').fill(code.toLowerCase().replace(/-/g, ' '));
  await ana.getByLabel('Sync password', { exact: true }).fill('ana has her own password');
  await ana.getByLabel('Sync password again').fill('ana has her own password');
  await ana.screenshot({ path: `${out}/phone-join.png` });
  await click(ana, 'Join');
  await click(ana, 'Recent spending', { timeout: 30000 });
  await wait(ana, 800);
  await ana.screenshot({ path: `${out}/phone-home-after-join.png` });
  const anaData = await stored(ana);
  assert.deepStrictEqual(Object.keys(anaData.months).sort(), Object.keys(JSON.parse(seed).months).sort(), 'Ana has every month');
  assert(anaData.months['2026-11'].expenses.some((e) => e.name === 'Rent'), 'Ana has the rent');
  console.log('✓ Ana joined and has the shared budget');

  // 3. Ana changes how shared costs are split; Ian's web app picks it up.
  await ana.goto(base + '/settings');
  await click(ana, '50 / 50');
  await wait(ana, 3500);
  await ian.goto(base + '/settings');
  await wait(ian, 3500);
  await ian.goto(base + '/account');
  await click(ian, 'Sync now');
  await wait(ian, 2500);
  assert.strictEqual((await stored(ian)).prefs.split, 'equal', 'Ian got Ana’s change');
  assert.strictEqual((await stored(ian)).prefs.theme, JSON.parse(seed).prefs?.theme, 'device-only prefs stay put');
  console.log('✓ A change on Ana’s phone reached Ian’s web app');

  // 4. Ian on a second computer: wrong password refused, right one unlocks.
  const ian2 = await newDevice(browser, desktop, false);
  await signIn(ian2, 'ian@example.com');
  await ian2.getByLabel('Sync password', { exact: true }).fill('not my password');
  await click(ian2, 'Unlock');
  await click(ian2, 'That password doesn’t open this budget.', { timeout: 30000 });
  await ian2.getByLabel('Sync password', { exact: true }).fill(PASSWORD);
  await ian2.screenshot({ path: `${out}/web-unlock.png` });
  await click(ian2, 'Unlock');
  await click(ian2, 'Recent spending', { timeout: 30000 });
  await wait(ian2, 1000);
  await ian2.screenshot({ path: `${out}/web-home-second-computer.png` });
  assert.strictEqual((await stored(ian2)).prefs.split, 'equal');
  console.log('✓ Ian unlocked on a second computer');

  // 5. Ana can't invite a third person.
  await ana.goto(base + '/account');
  await wait(ana, 2500);
  assert.strictEqual(await ana.getByText('Make an invite code').count(), 0, 'no invite once two people share');
  await ana.screenshot({ path: `${out}/phone-account.png` });
  console.log('✓ Household is full at two people');

  await browser.close();
  console.log('ALL WEB SYNC CHECKS PASSED');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
