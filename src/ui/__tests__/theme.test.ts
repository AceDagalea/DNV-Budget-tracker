import { colors } from '../cuenta-theme';
import { CUENTA, TEXT_SCALES } from '../theme';

describe('Cuenta theme', () => {
  it('takes its brand colours from cuenta-theme.ts', () => {
    expect(CUENTA.page).toBe(colors.cal);
    expect(CUENTA.ink).toBe(colors.ink);
    expect(CUENTA.pine).toBe(colors.cobalt);
    expect(CUENTA.cta).toBe(colors.saffron);
    expect(CUENTA.icon).toBe(colors.teja);
    expect(CUENTA.accent).toBe(colors.tejaText);
  });
  it('has only hex colours', () => {
    for (const v of Object.values(CUENTA)) expect(v).toMatch(/^#[0-9A-F]{6}$/i);
  });
  it('offers three text sizes', () => {
    expect(TEXT_SCALES).toEqual({ standard: 1, large: 1.15, larger: 1.3 });
  });
});
