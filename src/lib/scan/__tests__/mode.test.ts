import { effectiveMode } from '../scanner';

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() }));

describe('which scanner is used', () => {
  it('falls back to free reading without Premium', () => {
    expect(effectiveMode({ mode: 'server' }, false, true)).toBe('free');
    expect(effectiveMode({ mode: 'key' }, false, true)).toBe('free');
    expect(effectiveMode({ mode: 'sample' }, false, false)).toBe('sample');
  });

  it('only allows the maker’s own API key in development builds', () => {
    expect(effectiveMode({ mode: 'key' }, true, true)).toBe('key');
    expect(effectiveMode({ mode: 'key' }, true, false)).toBe('free');
    expect(effectiveMode({ mode: 'server' }, true, false)).toBe('server');
  });
});
