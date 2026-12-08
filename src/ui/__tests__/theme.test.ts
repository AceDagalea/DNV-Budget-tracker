import { DEFAULT_SCHEME, SCHEMES, palette } from '../theme';

describe('colour schemes', () => {
  it('defaults to Mediterráneo, also for unknown ids', () => {
    expect(DEFAULT_SCHEME).toBe('mediterraneo');
    expect(palette(undefined, false)).toMatchObject(SCHEMES.mediterraneo.light);
    expect(palette("nope" as never, true)).toMatchObject(SCHEMES.mediterraneo.dark);
  });
  it('gives every scheme a full light and dark palette of hex colours', () => {
    const keys = Object.keys(SCHEMES.pino.light).sort();
    for (const s of Object.values(SCHEMES)) {
      for (const p of [s.light, s.dark]) {
        expect(Object.keys(p).sort()).toEqual(keys);
        for (const v of Object.values(p)) expect(v).toMatch(/^#[0-9A-F]{6}$/i);
      }
    }
  });
});
