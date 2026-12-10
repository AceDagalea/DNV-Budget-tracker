import type { Prefs } from './budget';

/**
 * Paid features. Each one is checked with `hasFeature`, so a paywall can be added later
 * in one place without touching the screens that use them.
 */
export type PremiumFeature = 'aiScan' | 'sinkingFunds';

export const PREMIUM_FEATURES: Record<PremiumFeature, { title: string; blurb: string }> = {
  aiScan: {
    title: 'AI reading',
    blurb:
      'Receipts and Modelo 130 forms are read for free on your phone. AI reading is the upgrade: it copes with crumpled receipts, odd layouts and scanned forms, and tidies up product names.',
  },
  sinkingFunds: {
    title: 'Sinking funds',
    blurb:
      'Put a little aside every month for the costs you know are coming, like car insurance, IBI, Christmas or the quarterly tax payment, so they never catch you short.',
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
