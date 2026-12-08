# Autónomo+

A budgeting and tax app for Spanish autónomos (and their partner), built with Expo for iPhone, Android and the web.

## What it does now
- **First run:** a short setup asks for names, monthly incomes, whether you're autónomo, and your regular bills.
- **Home:** what's left to save this month, a ring of bills, spending and savings, what each person has left, the next Modelo 130 payment, recent spending and savings per month.
- **+ button:** one sheet to add spending (this month only), a monthly bill (carries over) or an income, with a keypad, suggestions, categories, who paid, and a business share for tax. Every save and delete can be undone.
- **Budget:** Spending, Bills and Income for any month. Tap the month for History: every month, what was saved, the total, and delete. Go back with ‹ to fill in past months.
- **Tax:** live Modelo 130 estimate for each quarter of 2026, how it's worked out, the form box by box, and the tax setup.
- **Settings:** which person you are, who is autónomo, split shared costs by income or 50/50, light/dark/system appearance, export a backup, delete all data.
- **Account & sync (optional):** sign in with an email code and use the same budget on your phone, your partner's phone and the web app. Everything is encrypted on the device before upload and kept in the EU. See [supabase/README.md](supabase/README.md).
- **Web app:** the same app in the browser, with a sidebar on wide screens (`npx expo start --web`, or `npm run build:web` for a static site).

## Try it on your phone
1. Install **Expo Go** from the App Store or Google Play.
2. On a computer with Node.js 22+: `npm install`, then `npx expo start`.
3. Scan the QR code with the iPhone camera, or from inside Expo Go on Android.

## Development
```bash
npm test           # unit tests for the budget and money logic
npm run typecheck  # TypeScript
```

Code layout:
- `src/app/` screens (Expo Router): `(tabs)/` for Home, Budget, Tax and Settings; `onboarding` for first run
- `src/features/` the Add sheet and list rows
- `src/ui/` theme (light and dark), icons, and shared UI pieces
- `src/lib/` pure logic (amounts in cents, month records, history), covered by tests
- `src/state/` app state and on-device storage

## Roadmap
1. Core budget app (this)
2. Spanish quarterly tax (Modelo 130) for autónomos
3. Real-world use and refinements
4. Public release on the App Store and Google Play
