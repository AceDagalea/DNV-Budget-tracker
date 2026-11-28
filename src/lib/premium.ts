import type { Prefs } from './budget';

/**
 * Paid features. Each one is checked with `hasFeature`, so a paywall can be added later
 * in one place without touching the screens that use them.
 */
export type PremiumFeature = 'receiptScan' | 'modelo130Import';

export const PREMIUM_FEATURES: Record<PremiumFeature, { title: string; blurb: string }> = {
  receiptScan: {
    title: 'Scan receipts',
    blurb: 'Take a photo of a grocery receipt and it fills in the shop, date, total and every line.',
  },
  modelo130Import: {
    title: 'Import filed Modelo 130',
    blurb:
      'Start budgeting today and still get the right tax for the year: upload the Modelo 130 forms you already filed instead of backdating months of income and expenses.',
  },
};

/**
 * Premium is on when the household has bought it (`prefs.premium`, set by a future paywall),
 * or when the maker unlock is on. The maker unlock only works in development builds
 * (Expo Go, `npx expo start`), so a store build can never be unlocked by it.
 */
export function isPremium(prefs: Pick<Prefs, 'premium' | 'makerUnlock'>, dev: boolean = __DEV__): boolean {
  if (prefs.premium) return true;
  return dev && prefs.makerUnlock !== false;
}

export const hasFeature = (prefs: Pick<Prefs, 'premium' | 'makerUnlock'>, _feature: PremiumFeature, dev?: boolean) =>
  isPremium(prefs, dev);
