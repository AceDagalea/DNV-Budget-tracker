import { hasFeature, isPremium } from '../premium';

describe('isPremium', () => {
  it('is on for a household that bought it, in any build', () => {
    expect(isPremium({ premium: true }, false)).toBe(true);
  });
  it('maker unlock works only in development builds', () => {
    expect(isPremium({}, true)).toBe(true);
    expect(isPremium({}, false)).toBe(false);
    expect(isPremium({ makerUnlock: true }, false)).toBe(false);
  });
  it('the maker can switch the unlock off to see the free app', () => {
    expect(isPremium({ makerUnlock: false }, true)).toBe(false);
    expect(hasFeature({ makerUnlock: false }, 'receiptScan', true)).toBe(false);
  });
});
