jest.mock('expo-file-system', () => ({ File: class {} }));
jest.mock('expo', () => ({ requireOptionalNativeModule: () => null }));
import { fromBase64 } from '../onDevice';

it('decodes base64 of any length', () => {
  for (const s of ['', 'a', 'ab', 'abc', 'abcd', '%PDF-1.7\nâã']) {
    const b64 = Buffer.from(s, 'latin1').toString('base64');
    expect(Buffer.from(fromBase64(b64)).toString('latin1')).toBe(s);
    expect(Buffer.from(fromBase64(b64.replace(/=/g, '') + '\n')).toString('latin1')).toBe(s);
  }
});
