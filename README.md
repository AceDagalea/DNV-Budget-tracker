# DNV Budget

A budgeting app for couples with a combined income, built with Expo (React Native) for iPhone and Android.

## What it does now
- **Budget tab:** add, edit and delete each person's monthly income and your fixed monthly expenses. The top card shows what's left over after fixed expenses.
- **History tab:** every month with its income, expenses and leftover, plus the total left over across all months. Tap a month to view or correct it.
- A new month starts as a copy of the previous month's items, so you only change what's different. Editing one month never changes another.
- Data is saved on the phone. Syncing between two phones is planned next.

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
- `src/app/` screens (Expo Router)
- `src/components/` UI pieces
- `src/lib/` pure logic (amounts in cents, month records, history), covered by tests
- `src/state/` app state and on-device storage

## Roadmap
1. Core budget app (this)
2. Spanish quarterly tax (Modelo 130) for autónomos
3. Real-world use and refinements
4. Public release on the App Store and Google Play
