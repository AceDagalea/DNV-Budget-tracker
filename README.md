# DNV Budget

A budgeting app for couples with a combined income, built with Expo (React Native) for iPhone and Android.

## What it does now
- **Budget tab:** each person's monthly income and the fixed monthly expenses. The top card shows what's left to save, and what's left for each person.
- **Spending tab:** one-off expenses for this month only. They count toward this month and never carry over.
- **History tab:** every month with income, spending and what was saved, plus the total saved. Add a past month to fill in older data, and open any month to view, correct or delete it.
- Each expense can be marked **tax deductible** with a percentage, and set as **paid from** one person's income or shared. Shared costs are split in proportion to income.
- A new month starts with the previous month's income and fixed expenses. Editing one month never changes another.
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
- `src/app/` screens (Expo Router): `(tabs)/` for Budget, Spending and History; `month/[month]` for any single month
- `src/components/` UI pieces
- `src/lib/` pure logic (amounts in cents, month records, history), covered by tests
- `src/state/` app state and on-device storage

## Roadmap
1. Core budget app (this)
2. Spanish quarterly tax (Modelo 130) for autónomos
3. Real-world use and refinements
4. Public release on the App Store and Google Play
