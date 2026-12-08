import { createHash } from 'crypto';

import { sha256Hex } from '../sha256';

const node = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex').toUpperCase();

describe('sha256Hex', () => {
  it('matches known vectors', () => {
    expect(sha256Hex('')).toBe('E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855');
    expect(sha256Hex('abc')).toBe('BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD');
  });
  it('matches Node for UTF-8 text and block boundaries', () => {
    for (const s of ['Autónomo+ ñandú €', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'x'.repeat(1000), '😀 emoji']) {
      expect(sha256Hex(s)).toBe(node(s));
    }
  });
});
